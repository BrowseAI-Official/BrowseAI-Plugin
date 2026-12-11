#!/usr/bin/env -S node
/**
 * The mechanical pass of the data QA checklist.
 *
 * Settles every check in ../checks.md marked `qa-scan`, across the whole file
 * rather than a sample, and names the ones it cannot settle so the report stays
 * complete. Read-only: it never writes to the file it is given.
 *
 * Usage (from the skill directory, Node 22.18 or later):
 *   node scripts/qa-scan.ts <file>... [options]
 *
 * Options and exit codes are in README.md, or run with --help.
 */

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { argv, exit, stdout } from "node:process";
import { parseArgs } from "node:util";

import { readTable, parseDelimited, type Table } from "./table.ts";
import {
  CHECKS,
  compareToPrevious,
  indexTable,
  judgementFor,
  scan,
  type ColumnProfile,
  type FieldRules,
  type Finding,
  type MisplacedValueRule,
  type ScanOptions,
  type ScanResult
} from "./checks.ts";

const HELP = `qa-scan: the mechanical pass of the data QA checklist

  node scripts/qa-scan.ts <file>... [options]

Reads CSV, TSV, JSON, JSONL and XLSX.

  --schema <path>        The expected schema. A .txt of one field per line, a .json
                         array or { "columns": [...] }, or a .csv whose header row
                         is the schema. Without it, check 4 cannot be settled and
                         check 5 falls back to column-name patterns.
  --key <column>         Natural key, repeatable. Defaults to the first column.
  --url-column <column>  Column defined to hold a link, repeatable. Detected by
                         name when not given.
  --expect-rows <n>      Record count from the source's own index (check 12).
  --category <column>    Controlled column carrying the category (check 13).
  --expect <a=1,b=2>     Expected count per category (check 13).
  --not-published <a,b>  Fields already recorded as not published by this source,
                         per check 14. An empty column named here is expected
                         rather than a blocker.
  --field-rules <path>   This dataset's own column rules (checks 11, 21, 22 and
                         30). JSON:
                         { "nameColumn", "categoryColumn", "misplacedValues":
                         [{ "columns": [...], "pattern", "describedAs" }],
                         "nameNoise": [{ "pattern", "describedAs" }],
                         "openedInExcel": true, "excelSkipColumns": [...],
                         "distinctColumnPairs": [{ "columns": [a, b],
                         "describedAs" }] }.
                         Without it, 21 and 22 cannot be settled mechanically.
  --compare-to <path>    The earlier file this one replaces (check 31).
  --check-urls           Resolve every distinct source URL (check 32).
  --url-limit <n>        Cap on URLs resolved. Default 300.
  --sheet <name>         Worksheet to read from an XLSX. Default the first.
  --max-examples <n>     Examples printed per finding. Default 3.
  --json                 Emit findings as JSON instead of a report.
  --help

Exit codes:
  4  nothing failed, but checks are still unsettled and have to be run against the
     source by hand. This is the best a mechanical pass alone can return, because
     checks 1, 2, 9, 14 to 18, 21, 22, 26, 28, 29 and 31 need the source, the
     request or the user's own rules. A 4 is not a pass: "can't tell" is a finding
  1  at least one non-blocker failure
  2  at least one blocker. The data is not ready to use
  3  the input could not be read, which is check 1 failing
  0  nothing failed and nothing was left unsettled. Reserved, and unreachable from a
     scan alone, so do not treat it as the success code
`;

interface Cli {
  files: string[];
  options: ScanOptions;
  sheet?: string;
  compareTo?: string;
  checkUrls: boolean;
  urlLimit: number;
  json: boolean;
}

function loadSchema(path: string): string[] {
  const text = readFileSync(path, "utf8").replace(/^\ufeff/, "");
  if (path.toLowerCase().endsWith(".json")) {
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) return parsed.map(String);
    const obj = parsed as Record<string, unknown>;
    const list = ["columns", "fields", "schema"]
      .map(k => obj[k])
      .find(Array.isArray);
    if (!list)
      throw new Error(
        `${path}: expected an array, or an object with a columns/fields/schema array`
      );
    return (list as unknown[]).map(String);
  }
  if (/\.(csv|tsv)$/i.test(path)) {
    const delimiter = path.toLowerCase().endsWith(".tsv") ? "\t" : ",";
    const header = parseDelimited(text, delimiter)[0] ?? [];
    return header.map(c => c.trim()).filter(c => c !== "");
  }
  return text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l !== "" && !l.startsWith("#"));
}

/**
 * The dataset's own column rules for checks 11, 21, 22 and 30.
 *
 * This is the only route by which the scanner learns anything about one dataset's
 * schema. Patterns are compiled case-insensitively unless the rule says otherwise,
 * and `g` / `y` are stripped because a stateful regex would match every other row.
 */
function loadFieldRules(path: string): FieldRules {
  const parsed = JSON.parse(
    readFileSync(path, "utf8").replace(/^\ufeff/, "")
  ) as Record<string, unknown>;
  const entries = Array.isArray(parsed.misplacedValues)
    ? parsed.misplacedValues
    : [];
  const misplacedValues: MisplacedValueRule[] = entries.map((entry, i) => {
    const rule = entry as Record<string, unknown>;
    const columns = Array.isArray(rule.columns) ? rule.columns.map(String) : [];
    const where = `--field-rules: misplacedValues[${i}]`;
    if (columns.length === 0) throw new Error(`${where} names no columns`);
    if (typeof rule.pattern !== "string")
      throw new Error(`${where} has no pattern`);
    if (typeof rule.describedAs !== "string")
      throw new Error(`${where} has no describedAs`);
    const flags =
      typeof rule.flags === "string" ? rule.flags.replace(/[gy]/g, "") : "i";
    return {
      columns,
      pattern: new RegExp(rule.pattern, flags),
      describedAs: rule.describedAs
    };
  });
  const noise = Array.isArray(parsed.nameNoise) ? parsed.nameNoise : [];
  const nameNoise = noise.map((entry, i) => {
    const rule = entry as Record<string, unknown>;
    const where = `--field-rules: nameNoise[${i}]`;
    if (typeof rule.pattern !== "string")
      throw new Error(`${where} has no pattern`);
    if (typeof rule.describedAs !== "string")
      throw new Error(`${where} has no describedAs`);
    const flags =
      typeof rule.flags === "string" ? rule.flags.replace(/[gy]/g, "") : "i";
    return {
      pattern: new RegExp(rule.pattern, flags),
      describedAs: rule.describedAs
    };
  });
  return {
    nameColumn:
      typeof parsed.nameColumn === "string" ? parsed.nameColumn : undefined,
    categoryColumn:
      typeof parsed.categoryColumn === "string"
        ? parsed.categoryColumn
        : undefined,
    misplacedValues,
    nameNoise,
    openedInExcel: parsed.openedInExcel === true,
    excelSkipColumns: Array.isArray(parsed.excelSkipColumns)
      ? parsed.excelSkipColumns.map(String)
      : undefined,
    distinctColumnPairs: Array.isArray(parsed.distinctColumnPairs)
      ? parsed.distinctColumnPairs.map((entry, i) => {
          const rule = entry as Record<string, unknown>;
          const columns = Array.isArray(rule.columns)
            ? rule.columns.map(String)
            : [];
          if (columns.length !== 2)
            throw new Error(
              `--field-rules: distinctColumnPairs[${i}] needs exactly two columns`
            );
          return {
            columns: [columns[0], columns[1]] as [string, string],
            describedAs: String(rule.describedAs ?? "copied")
          };
        })
      : undefined
  };
}

function parseExpect(raw: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const pair of raw.split(",")) {
    const at = pair.lastIndexOf("=");
    if (at === -1)
      throw new Error(`--expect: "${pair}" is not <category>=<count>`);
    const name = pair.slice(0, at).trim();
    const count = Number(pair.slice(at + 1).trim());
    if (!Number.isFinite(count))
      throw new Error(`--expect: "${pair}" has no numeric count`);
    out.set(name, count);
  }
  return out;
}

function cli(): Cli {
  const { values, positionals } = parseArgs({
    args: argv.slice(2),
    allowPositionals: true,
    options: {
      schema: { type: "string" },
      key: { type: "string", multiple: true },
      "url-column": { type: "string", multiple: true },
      "expect-rows": { type: "string" },
      category: { type: "string" },
      expect: { type: "string" },
      "not-published": { type: "string" },
      "field-rules": { type: "string" },
      "compare-to": { type: "string" },
      "check-urls": { type: "boolean", default: false },
      "url-limit": { type: "string" },
      sheet: { type: "string" },
      "max-examples": { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", default: false }
    }
  });

  if (values.help || positionals.length === 0) {
    stdout.write(HELP);
    exit(positionals.length === 0 && !values.help ? 3 : 0);
  }

  const number = (
    raw: string | undefined,
    flag: string
  ): number | undefined => {
    if (raw === undefined) return undefined;
    const n = Number(raw);
    if (!Number.isFinite(n))
      throw new Error(`${flag}: "${raw}" is not a number`);
    return n;
  };

  return {
    files: positionals,
    sheet: values.sheet,
    compareTo: values["compare-to"],
    checkUrls: values["check-urls"] === true,
    urlLimit: number(values["url-limit"], "--url-limit") ?? 300,
    json: values.json === true,
    options: {
      schema: values.schema ? loadSchema(values.schema) : undefined,
      keys: values.key ?? [],
      urlColumns: values["url-column"],
      expectRows: number(values["expect-rows"], "--expect-rows"),
      categoryColumn: values.category,
      expectByCategory: values.expect ? parseExpect(values.expect) : undefined,
      notPublished: values["not-published"]
        ?.split(",")
        .map(c => c.trim())
        .filter(c => c !== ""),
      fieldRules: values["field-rules"]
        ? loadFieldRules(values["field-rules"])
        : undefined,
      maxExamples: number(values["max-examples"], "--max-examples") ?? 3,
      siblings: []
    }
  };
}

// ---------------------------------------------------------------------------
// Check 32, the network half
// ---------------------------------------------------------------------------

interface Resolution {
  url: string;
  /** An HTTP status the server actually returned, or a transport failure. */
  status: number | string;
  /** True when nothing was reached, so the URL is unchecked rather than broken. */
  unreachable: boolean;
}

async function resolveUrls(
  urls: string[],
  limit: number
): Promise<Resolution[]> {
  const queue = urls.slice(0, limit);
  const out: Resolution[] = [];
  const workers = Array.from(
    { length: Math.min(8, queue.length) },
    async () => {
      for (;;) {
        const url = queue.shift();
        if (url === undefined) return;
        const status = await probe(url);
        out.push({ url, status, unreachable: typeof status !== "number" });
      }
    }
  );
  await Promise.all(workers);
  return out;
}

/** Why a request failed, in words a note can carry. `fetch` reports the cause one level down. */
function describeError(err: unknown): string {
  const e = err as {
    name?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };
  if (e?.name === "TimeoutError") return "timed out after 15s";
  const code = e?.cause?.code ?? e?.cause?.message ?? e?.message ?? e?.name;
  return `unreachable (${code ?? "unknown error"})`;
}

async function probe(url: string): Promise<number | string> {
  const attempt = async (method: "HEAD" | "GET"): Promise<number> => {
    const response = await fetch(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(15_000)
    });
    return response.status;
  };
  try {
    const status = await attempt("HEAD");
    // Plenty of sources refuse HEAD but serve the page, so confirm before reporting it.
    if (status === 405 || status === 501 || status === 403)
      return await attempt("GET");
    return status;
  } catch (err) {
    try {
      return await attempt("GET");
    } catch (second) {
      return describeError(second ?? err);
    }
  }
}

function urlValues(table: Table, options: ScanOptions): string[] {
  const index = indexTable(table, options);
  const seen = new Set<string>();
  for (const row of table.rows) {
    for (const c of index.urlIndexes) {
      const value = (row[c] ?? "").trim();
      if (value !== "" && /^https?:\/\//i.test(value)) seen.add(value);
    }
  }
  return [...seen];
}

/**
 * Turns the resolution results into check 32.
 *
 * A server that answered with 404 or 500 is a dead source location. A TLS or
 * connection failure is this client not getting there, which is a different finding
 * and not the record's fault: some sources serve an incomplete certificate chain
 * that a browser tolerates and a strict client rejects, and reporting that as "does
 * not load" would send someone after a page that is fine.
 */
function urlFinding(
  resolutions: Resolution[],
  distinct: number,
  limit: number,
  existing: Finding
): Finding {
  // Nothing to resolve leaves the static reading of the URLs as the whole answer.
  if (distinct === 0) return existing;

  const dead = resolutions.filter(
    r => typeof r.status === "number" && r.status >= 400
  );
  const unreachable = resolutions.filter(r => r.unreachable);
  const partial = distinct > limit;
  const capped = partial
    ? ` Only the first ${limit} of ${distinct} were resolved, so the rest is unchecked: raise --url-limit to settle it.`
    : "";
  const shapeProblem = existing.status === "fail" ? ` ${existing.detail}.` : "";
  const blocked =
    unreachable.length > 0
      ? ` ${plural(
          unreachable.length,
          "URL"
        )} could not be reached from here at all, which is an access problem rather than a dead page: check one in a browser before reporting it.`
      : "";
  const examples = [
    ...dead.slice(0, 8).map(r => `${r.status}: ${r.url}`),
    ...unreachable.slice(0, 4).map(r => `unchecked, ${r.status}: ${r.url}`),
    ...existing.examples
  ];

  if (dead.length === 0) {
    // A capped or partly unreachable run has not checked the file, so it cannot pass.
    const settled = !partial && unreachable.length === 0;
    return {
      ...existing,
      status:
        existing.status === "fail" ? "fail" : settled ? "pass" : "cant_tell",
      detail: `${plural(
        resolutions.length - unreachable.length,
        "source URL"
      )} resolved and none returned an error.${shapeProblem}${blocked}${capped}`,
      examples
    };
  }
  return {
    ...existing,
    status: "fail",
    detail: `${dead.length} of ${resolutions.length} source URLs answered with an error status.${shapeProblem}${blocked}${capped}`,
    examples
  };
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const STATUS_LABEL: Record<Finding["status"], string> = {
  fail: "fail",
  pass: "clean",
  cant_tell: "can't tell"
};

const plural = (n: number, one: string): string =>
  `${n} ${n === 1 ? one : `${one}s`}`;

function renderFinding(f: Finding): string {
  const lines = [
    `- **Check ${f.check}, ${f.title}** (tier ${f.tier}, ${
      STATUS_LABEL[f.status]
    }): ${f.detail}`
  ];
  for (const example of f.examples) lines.push(`  - ${example}`);
  return lines.join("\n");
}

function renderProfile(profile: ColumnProfile[], rows: number): string {
  const lines = [
    "| Column | Filled | Distinct | Median len | Max len | Numeric | Notes |",
    "|---|---|---|---|---|---|---|"
  ];
  for (const p of profile) {
    lines.push(
      `| ${p.column || "(blank header)"} | ${p.filled}/${rows} (${Math.round(
        p.fillRate * 100
      )}%) | ${p.distinct} | ${p.medianLength} | ${p.maxLength} | ${Math.round(
        p.numericShare * 100
      )}% | ${p.flags.join("; ")} |`
    );
  }
  return lines.join("\n");
}

function render(table: Table, result: ScanResult, extra: Finding[]): string {
  const findings = [
    ...result.findings.filter(f => !extra.some(e => e.check === f.check)),
    ...extra
  ].sort((a, b) => a.check - b.check);
  const blockers = findings.filter(f => f.status === "fail" && f.blocker);
  const failures = findings.filter(f => f.status === "fail" && !f.blocker);
  const unsettled = findings.filter(f => f.status === "cant_tell");
  const clean = findings.filter(f => f.status === "pass");

  const out: string[] = [];
  out.push(`# QA scan: ${table.name}`);
  out.push(
    `${table.format.toUpperCase()}, ${plural(
      table.rows.length,
      "record"
    )} by ${plural(table.columns.length, "column")}. \`${table.path}\``
  );
  if (table.notes.length > 0)
    out.push(`Parse notes: ${table.notes.join("; ")}.`);

  const section = (title: string, list: Finding[]) => {
    if (list.length === 0) return;
    out.push(`\n## ${title}`);
    out.push(list.map(renderFinding).join("\n"));
  };

  section("Blockers, fix these before the data is used", blockers);
  section("Failures", failures);
  section("Could not be settled here", unsettled);

  if (clean.length > 0) {
    out.push("\n## Clean");
    out.push(
      clean.map(f => `- Check ${f.check}, ${f.title}: ${f.detail}`).join("\n")
    );
  }

  out.push("\n## Column profile");
  out.push(renderProfile(result.profile, table.rows.length));

  out.push("\n## Not settled by this script, run these against the source");
  out.push(
    judgementFor(result, findings)
      .map(
        j =>
          `- **Check ${j.check}, ${j.title}**${
            j.pointer ? `: ${j.pointer}` : ""
          }`
      )
      .join("\n")
  );

  if (result.sample.length > 0) {
    out.push("\n## Suggested sample for the judgement pass");
    out.push(result.sample.map(s => `- ${s}`).join("\n"));
  }

  out.push("\n## Verdict");
  out.push(
    `${plural(blockers.length, "blocker")}, ${plural(
      failures.length,
      "failure"
    )}, ${unsettled.length} not settled here, ${clean.length} clean.`
  );
  out.push(
    blockers.length > 0
      ? "**This file is not ready to use** until the blockers are fixed at the robot or table and the file is re-exported and re-checked."
      : "No blocker found by the mechanical pass. The check is not complete until the judgement checks above are run against the source and written up."
  );

  return `${out.join("\n")}\n`;
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  let config: Cli;
  try {
    config = cli();
  } catch (err) {
    console.error(
      `qa-scan: ${err instanceof Error ? err.message : String(err)}`
    );
    return exit(3);
  }

  const tables: Table[] = [];
  for (const file of config.files) {
    try {
      tables.push(readTable(file, readFileSync(file), config.sheet));
    } catch (err) {
      console.error(
        `qa-scan: ${file}: ${err instanceof Error ? err.message : String(err)}`
      );
      console.error(
        "Check 1 fails on a file that will not open. Report the format you got against the format that was expected."
      );
      return exit(3);
    }
  }

  let previous: Table | undefined;
  if (config.compareTo !== undefined) {
    try {
      previous = readTable(
        config.compareTo,
        readFileSync(config.compareTo),
        config.sheet
      );
    } catch (err) {
      console.error(
        `qa-scan: --compare-to ${config.compareTo}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      return exit(3);
    }
  }

  const reports: string[] = [];
  const payload: unknown[] = [];
  let worst = 0;
  let unsettled = false;

  for (const table of tables) {
    const options: ScanOptions = {
      ...config.options,
      siblings: tables.filter(t => t !== table).map(t => basename(t.path))
    };
    const result = scan(table, options);
    const extra: Finding[] = [];

    if (config.checkUrls) {
      const urls = urlValues(table, options);
      const resolutions = await resolveUrls(urls, config.urlLimit);
      const shape = result.findings.find(f => f.check === 32)!;
      extra.push(urlFinding(resolutions, urls.length, config.urlLimit, shape));
    }
    if (previous) extra.push(compareToPrevious(previous, table, options));

    const findings = [
      ...result.findings.filter(f => !extra.some(e => e.check === f.check)),
      ...extra
    ];
    // A blocker outranks a failure, and both outrank "nothing failed but the run did
    // not settle everything", which must not read as a clean pass to a caller.
    if (findings.some(f => f.status === "fail" && f.blocker))
      worst = Math.max(worst, 2);
    else if (findings.some(f => f.status === "fail"))
      worst = Math.max(worst, 1);
    else if (
      findings.some(f => f.status === "cant_tell") ||
      result.judgement.length > 0
    ) {
      unsettled = true;
    }

    if (config.json) {
      payload.push({
        file: table.path,
        format: table.format,
        records: table.rows.length,
        columns: table.columns,
        notes: table.notes,
        findings: findings.sort((a, b) => a.check - b.check),
        judgement: judgementFor(result, findings),
        profile: result.profile,
        sample: result.sample
      });
    } else {
      reports.push(render(table, result, extra));
    }
  }

  stdout.write(
    config.json
      ? `${JSON.stringify(payload, null, 2)}\n`
      : reports.join("\n---\n\n")
  );
  exit(worst === 0 && unsettled ? 4 : worst);
}

await main();
