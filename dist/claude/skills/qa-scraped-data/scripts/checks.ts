/**
 * The mechanical half of the data QA checklist.
 *
 * One function per check in ../checks.md, keeping the same numbering, so a finding
 * here can be quoted straight into the report. Checks that need the source page
 * open are not implemented and not silently dropped either: they come back in
 * `judgement`, with a pointer computed from the file where the file can suggest
 * where to look.
 *
 * Nothing here mutates the table. QA reports; the fix happens in the robot or the
 * table, never in the file.
 */

import type { Table } from "./table.ts";
import {
  agree,
  columnIndex,
  detectMojibake,
  excelConversion,
  type ExcelConversion,
  EXPIRING_URL_PARAM,
  FILTER_SHAPED_URL,
  indexTable,
  INTERNAL_COLUMN,
  isAllCaps,
  isNumericish,
  normaliseText,
  normaliseVocab,
  plural,
  profileColumns,
  sameColumnName,
  trim,
  URL_VALUE,
  urlAncestors,
  type ColumnProfile,
  type FieldRules,
  type Indexed,
  type ScanOptions
} from "./detect.ts";

export type {
  ColumnProfile,
  FieldRules,
  Indexed,
  MisplacedValueRule,
  ScanOptions
} from "./detect.ts";
export { indexTable } from "./detect.ts";

export type Status = "fail" | "pass" | "cant_tell";

export interface Finding {
  check: number;
  title: string;
  tier: 1 | 2 | 3 | 4;
  blocker: boolean;
  status: Status;
  detail: string;
  examples: string[];
}

export interface Judgement {
  check: number;
  title: string;
  /** What the file suggests looking at first. Empty when the file cannot say. */
  pointer: string;
}

export interface ScanResult {
  findings: Finding[];
  judgement: Judgement[];
  profile: ColumnProfile[];
  /** Records worth opening by hand in the judgement pass, with why. */
  sample: string[];
}

interface CheckMeta {
  title: string;
  tier: 1 | 2 | 3 | 4;
  blocker?: true;
}

export const CHECKS: Record<number, CheckMeta> = {
  1: {
    title: "The file opens and is in the expected format",
    tier: 1,
    blocker: true
  },
  2: {
    title: "The data is for the subject that was requested",
    tier: 1,
    blocker: true
  },
  3: {
    title: "No column is empty across the whole file",
    tier: 1,
    blocker: true
  },
  4: { title: "The schema matches what was expected", tier: 1, blocker: true },
  5: {
    title: "No pipeline columns left in the file",
    tier: 1,
    blocker: true
  },
  6: { title: "Every row is a record, not navigation", tier: 1 },
  7: { title: "No duplicate records", tier: 1 },
  8: { title: "Character encoding is intact", tier: 1 },
  9: { title: "The content is in the requested language", tier: 1 },
  10: { title: "One unambiguous file", tier: 1 },
  11: {
    title: "Every value survives opening in Excel",
    tier: 1,
    blocker: true
  },
  12: {
    title: "Record count reconciles against the source's own index",
    tier: 2
  },
  13: { title: "No whole category is silently absent", tier: 2 },
  14: { title: "Fields that sit one click deeper are followed", tier: 2 },
  15: { title: "Coverage is measured against what was requested", tier: 2 },
  16: { title: "Unit and type match the label the source uses", tier: 3 },
  17: { title: "Composite values are split into their fields", tier: 3 },
  18: { title: "The variant rule is applied consistently", tier: 3 },
  19: { title: "The value is the information, not a link to it", tier: 3 },
  20: { title: "Label text is stripped from the value", tier: 3 },
  21: { title: "No field carries another field's content", tier: 3 },
  22: { title: "Category and name are not conflated", tier: 3 },
  23: { title: "Controlled vocabulary is normalised", tier: 3 },
  24: { title: "List values are complete", tier: 3 },
  25: { title: "Value length fits the field", tier: 3 },
  26: { title: "Values come from the page, not from the URL", tier: 3 },
  27: { title: "No stray line breaks or padding inside values", tier: 3 },
  28: { title: "Cross-field rules hold on every row", tier: 3 },
  29: { title: "A claim that a value is unavailable is verified", tier: 3 },
  30: { title: "Each record carries its own values", tier: 3 },
  31: {
    title: "A re-export changed what it was meant to and nothing else",
    tier: 4,
    blocker: true
  },
  32: { title: "Source locations are still valid", tier: 4 }
};

/**
 * Says how much was found and how much is printed, so trimming a long list never
 * understates the finding. A note naming 3 of 12 affected columns without saying so
 * is a run reporting less than it found.
 */
function breadth(found: number, unit: string, shown: number): string {
  return found <= shown
    ? plural(found, unit)
    : `${plural(found, unit)}, ${shown} shown`;
}

/** The first of `names` that is a column of this file, or -1. */
function findColumn(table: Table, names: string[]): number {
  for (const name of names) {
    const i = columnIndex(table.columns, name);
    if (i >= 0) return i;
  }
  return -1;
}

function finding(
  check: number,
  status: Status,
  detail: string,
  examples: string[] = []
): Finding {
  const meta = CHECKS[check];
  return {
    check,
    title: meta.title,
    tier: meta.tier,
    blocker: meta.blocker === true,
    status,
    detail,
    examples
  };
}

// ---------------------------------------------------------------------------
// Tier 1
// ---------------------------------------------------------------------------

/** 3. Columns that are blank for every record, and the ones that are nearly blank. */
function checkEmptyColumns(
  table: Table,
  profile: ColumnProfile[],
  options: ScanOptions
): Finding {
  if (table.rows.length === 0) {
    return finding(3, "fail", "the file has a header row and no records");
  }
  const known = new Set(
    (options.notPublished ?? []).map(c => c.trim().toLowerCase())
  );
  const allEmpty = profile.filter(p => p.filled === 0);
  const empty = allEmpty.filter(p => !known.has(p.column.trim().toLowerCase()));
  const expected = allEmpty.filter(p =>
    known.has(p.column.trim().toLowerCase())
  );
  const sparse = profile.filter(p => p.filled > 0 && p.fillRate < 0.15);
  const recorded =
    expected.length > 0
      ? [
          `recorded as not published by this source, so expected: ${expected
            .map(p => p.column)
            .join(", ")}`
        ]
      : [];

  if (empty.length > 0) {
    return finding(
      3,
      "fail",
      `${plural(
        empty.length,
        "column"
      )} populated on no record at all, out of ${table.columns.length}`,
      [...empty.map(p => `${p.column}: 0 of ${table.rows.length}`), ...recorded]
    );
  }
  // One pass branch, assembled from whatever holds. Two separate branches dropped the
  // not-published note whenever a sparse column also existed, which is the common case.
  const detail = [
    expected.length > 0
      ? `every column is populated somewhere except the ${expected.length} already recorded as not published`
      : `every column is populated on at least one of ${table.rows.length} records`,
    sparse.length > 0
      ? `${plural(
          sparse.length,
          "column"
        )} under 15% filled, which is check 14 rather than this one`
      : ""
  ]
    .filter(s => s !== "")
    .join(". ");

  return finding(3, "pass", detail, [
    ...recorded,
    ...sparse
      .slice(0, options.maxExamples)
      .map(
        p =>
          `${p.column}: ${p.filled} of ${table.rows.length} (${Math.round(
            p.fillRate * 100
          )}%)`
      )
  ]);
}

/** 4. Header row against the schema of record. */
function checkSchema(table: Table, options: ScanOptions): Finding {
  const seen = new Map<string, number>();
  for (const c of table.columns) seen.set(c, (seen.get(c) ?? 0) + 1);
  const duplicated = [...seen.entries()]
    .filter(([, n]) => n > 1)
    .map(([c, n]) => `${c} appears ${n} times`);
  const blank = table.columns.filter(c => c === "").length;

  if (!options.schema) {
    const detail =
      "no schema of record was supplied, so the header row cannot be diffed. Pass --schema";
    const notes = [...duplicated];
    if (blank > 0) notes.push(`${plural(blank, "header cell")} blank`);
    return finding(4, "cant_tell", detail, notes);
  }

  const expected = options.schema;
  const missing = expected.filter(
    e => !table.columns.some(c => sameColumnName(c, e))
  );
  const unexpected = table.columns.filter(
    c => c !== "" && !expected.some(e => sameColumnName(e, c))
  );
  const shared = table.columns.filter(c =>
    expected.some(e => sameColumnName(e, c))
  );
  const sharedExpectedOrder = expected.filter(e =>
    table.columns.some(c => sameColumnName(c, e))
  );
  const reordered = shared.some(
    (c, i) => !sameColumnName(c, sharedExpectedOrder[i] ?? "")
  );

  const problems: string[] = [];
  if (missing.length > 0) problems.push(`missing: ${missing.join(", ")}`);
  if (unexpected.length > 0) {
    problems.push(
      `not in the expected schema: ${unexpected.join(
        ", "
      )} (a scope question, not something to drop quietly)`
    );
  }
  if (duplicated.length > 0)
    problems.push(`duplicated: ${duplicated.join("; ")}`);
  if (blank > 0) problems.push(`${plural(blank, "header cell")} blank`);

  // Column order is reported but never fails the check. A schema tab is usually a
  // horizontal list of field names rather than a statement of column order, and
  // readers cite the column letters of the file they actually open. Failing a
  // blocker-tier check on order alone produces findings on files that are fine.
  if (reordered) {
    problems.push(
      "note, not a defect: the shared fields sit in a different order from the expected schema. Confirm whether order matters to whoever reads the file before treating that as wrong"
    );
  }

  const real = problems.filter(p => !p.startsWith("note, not a defect"));
  return real.length === 0
    ? finding(
        4,
        "pass",
        `all ${expected.length} expected fields present`,
        problems
      )
    : finding(
        4,
        "fail",
        `header row differs from the expected schema`,
        problems
      );
}

/** 5. Columns that exist for the extraction pipeline rather than for the reader. */
function checkInternalColumns(table: Table, options: ScanOptions): Finding {
  const hits = table.columns.filter(
    c => c !== "" && INTERNAL_COLUMN.some(p => p.test(c))
  );
  if (hits.length === 0)
    return finding(5, "pass", "no column name looks like a pipeline artefact");

  const inSchema = options.schema
    ? hits.filter(c => options.schema!.some(e => sameColumnName(e, c)))
    : [];
  const notInSchema = hits.filter(c => !inSchema.includes(c));

  const notes = notInSchema.map(c => c);
  if (inSchema.length > 0) {
    notes.push(`in the expected schema, so leave them: ${inSchema.join(", ")}`);
  }
  notes.push(
    "check the user's own convention before stripping: a leading underscore or a source URL column may be something they asked for"
  );

  if (notInSchema.length === 0) {
    return finding(
      5,
      "pass",
      "every pipeline-looking column is in the expected schema",
      notes
    );
  }
  const looks = agree(notInSchema.length, "looks", "look");

  // With a schema in hand, check 4 already reports these as fields nobody asked for,
  // and that is the verdict. Firing a second blocker here would call an origin-URL
  // column a leftover when the schema may simply not have listed it.
  if (options.schema) {
    return finding(
      5,
      "pass",
      `${plural(
        notInSchema.length,
        "column"
      )} ${looks} like a pipeline artefact rather than a data field. Check 4 carries the verdict, since they are not in the expected schema`,
      notes
    );
  }
  return finding(
    5,
    "cant_tell",
    `${plural(
      notInSchema.length,
      "column"
    )} ${looks} like a pipeline artefact. With no schema supplied this needs confirming rather than failing`,
    notes
  );
}

/** 6. Listing pages, filtered searches and header rows captured as records. */
function checkNavigationRows(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  const problems: string[] = [];
  const examples: string[] = [];
  /** Things worth saying that are not defects, so they never make this check fail. */
  const notes: string[] = [];

  const blankKey: number[] = [];
  const parameterised: number[] = [];
  /** Rows whose URL carries a plain query string, which may just be how the source addresses pages. */
  const plainQuery: number[] = [];
  const parentPage: number[] = [];
  const headerAsRow: number[] = [];

  // A listing page captured as a record is an ancestor of other rows' URLs. Collect
  // every ancestor once, then a row is navigation if its own URL is in that set.
  const ancestors = new Set<string>();
  for (const row of table.rows) {
    for (const u of index.urlIndexes) {
      const value = (row[u] ?? "").trim();
      if (value !== "") for (const a of urlAncestors(value)) ancestors.add(a);
    }
  }

  let withUrl = 0;
  table.rows.forEach((row, r) => {
    if (
      index.keyIndexes.length > 0 &&
      index.keyIndexes.every(i => (row[i] ?? "").trim() === "")
    ) {
      blankKey.push(r);
    }
    if (
      row.length === table.columns.length &&
      row.every(
        (v, i) =>
          v.trim() !== "" &&
          v.trim().toLowerCase() === table.columns[i].toLowerCase()
      )
    ) {
      headerAsRow.push(r);
    }
    // Counted per row rather than per URL cell. Dividing query cells by URL cells let
    // extra link columns inflate the denominator, so a whole-column `?id=` pattern
    // read as a minority and failed on a file that a single link column would pass.
    let hasUrl = false;
    let filtered = false;
    let plain = false;
    let parent = false;
    for (const u of index.urlIndexes) {
      const value = (row[u] ?? "").trim();
      if (value === "") continue;
      hasUrl = true;
      if (FILTER_SHAPED_URL.test(value) || /#\S/.test(value)) filtered = true;
      else if (/\?\S/.test(value)) plain = true;
      if (ancestors.has(value.replace(/[?#].*$/, "").replace(/\/+$/, "")))
        parent = true;
    }
    if (hasUrl) withUrl += 1;
    if (filtered) parameterised.push(r);
    if (plain) plainQuery.push(r);
    if (parent) parentPage.push(r);
  });

  const push = (rows: number[], sentence: string, tag: string) => {
    if (rows.length === 0) return;
    const unique = [...new Set(rows)];
    problems.push(`${plural(unique.length, "row")} ${sentence}`);
    examples.push(
      ...unique
        .slice(0, options.maxExamples)
        .map(r => `${tag}: ${index.label(r)}`)
    );
  };

  push(blankKey, "with a blank identifying field", "blank identifier");
  push(headerAsRow, "repeating the header row as data", "header as data");
  push(
    parameterised,
    "whose URL carries a filter parameter or a page fragment",
    "filtered URL"
  );

  // A plain query string on most of the file is how the source addresses its pages,
  // not 40 listing pages captured as records. Only a minority is worth flagging.
  const minority = withUrl > 0 && plainQuery.length / withUrl <= 0.25;
  if (minority) {
    push(
      plainQuery,
      "whose URL carries a query string where the rest of the file has none",
      "query string"
    );
  } else if (plainQuery.length > 0) {
    notes.push(
      `${plural(
        plainQuery.length,
        "row"
      )} of the ${withUrl} carrying a URL have a query string, so it reads as how this source addresses pages rather than as navigation`
    );
  }
  push(
    parentPage,
    "whose URL is the parent of other rows in the file, so a listing page rather than a record",
    "listing page"
  );

  if (problems.length === 0) {
    return finding(
      6,
      "pass",
      `all ${table.rows.length} rows look like records`,
      notes
    );
  }
  return finding(6, "fail", problems.join(", "), [
    ...examples.slice(0, options.maxExamples * 2),
    ...notes
  ]);
}

/** 7. The same record twice, by key and by URL. */
function checkDuplicates(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  /** Rows sharing a value, grouped across the given columns as one composite value. */
  const groups = (indexes: number[]) => {
    const map = new Map<string, number[]>();
    if (indexes.length === 0) return map;
    table.rows.forEach((row, r) => {
      const key = indexes
        .map(i => (row[i] ?? "").trim().toLowerCase())
        .join("\u0000");
      if (key.replace(/\u0000/g, "") === "") return;
      map.set(key, [...(map.get(key) ?? []), r]);
    });
    return new Map([...map].filter(([, rows]) => rows.length > 1));
  };

  const byKey = groups(index.keyIndexes);
  // Each link column is grouped on its own. Joining them into one composite value
  // hides the case this check exists for: two rows on the same source URL that
  // happen to differ on a second link column, such as a brochure.
  const byUrlColumn = index.urlIndexes
    .map(i => ({
      column: table.columns[i] || `column ${i + 1}`,
      duplicates: groups([i])
    }))
    .filter(x => x.duplicates.size > 0);
  const urlGroupCount = byUrlColumn.reduce((n, x) => n + x.duplicates.size, 0);

  if (byKey.size === 0 && urlGroupCount === 0) {
    const what = [
      index.keyIndexes.length > 0
        ? `key (${index.keyIndexes.map(i => table.columns[i]).join(" + ")})`
        : null,
      index.urlIndexes.length > 0
        ? `URL (${index.urlIndexes.map(i => table.columns[i]).join(", ")})`
        : null
    ].filter(Boolean);
    return finding(
      7,
      what.length === 0 ? "cant_tell" : "pass",
      what.length === 0
        ? "no key column and no URL column to group by. Pass --key"
        : `no duplicates by ${what.join(" or by ")}`
    );
  }

  const examples: string[] = [];
  for (const { column, duplicates } of byUrlColumn) {
    for (const [, rows] of [...duplicates].slice(0, options.maxExamples)) {
      examples.push(
        `same ${column}: ${rows.map(r => index.label(r)).join(" | ")}`
      );
    }
  }
  for (const [, rows] of [...byKey].slice(0, options.maxExamples)) {
    examples.push(`same key: ${rows.map(r => index.label(r)).join(" | ")}`);
  }

  const appear = (n: number) => (n === 1 ? "appears" : "appear");
  const parts: string[] = [];
  if (urlGroupCount > 0) {
    // Name the column when the file has more than one, so the reader knows which.
    const where =
      index.urlIndexes.length > 1
        ? ` (${byUrlColumn.map(x => x.column).join(", ")})`
        : "";
    parts.push(
      `${plural(urlGroupCount, "URL")}${where} ${appear(
        urlGroupCount
      )} more than once, so the same page was captured twice`
    );
  }
  if (byKey.size > 0) {
    parts.push(
      `${plural(byKey.size, "key")} ${appear(
        byKey.size
      )} more than once, which may be two real records sharing a key`
    );
  }
  return finding(7, "fail", parts.join(". "), examples);
}

/** 8. Mojibake and lost characters. */
function checkEncoding(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  const byLabel = new Map<string, number>();
  const examples: string[] = [];

  table.rows.forEach((row, r) => {
    row.forEach((value, c) => {
      const label = detectMojibake(value);
      if (label === null) return;
      byLabel.set(label, (byLabel.get(label) ?? 0) + 1);
      if (examples.length < options.maxExamples) {
        const where = `${table.columns[c] || `column ${c + 1}`} · ${index.label(
          r
        )}`;
        examples.push(
          where.includes(trim(value, 60))
            ? where
            : `${where}: ${trim(value, 60)}`
        );
      }
    });
  });

  const headerHits = table.columns.filter(c => detectMojibake(c) !== null);
  if (byLabel.size === 0 && headerHits.length === 0) {
    return finding(
      8,
      "pass",
      "no mojibake sequence found in any cell or header"
    );
  }
  const detail = [...byLabel.entries()]
    .map(([label, n]) => `${plural(n, "cell")}: ${label}`)
    .join("; ");
  if (headerHits.length > 0)
    examples.unshift(`headers affected: ${headerHits.join(", ")}`);
  return finding(8, "fail", detail || "headers affected", examples);
}

/** 10. Siblings that leave the reader choosing which file is current. */
function checkOneFile(table: Table, options: ScanOptions): Finding {
  const versioned =
    /(^|[\s_.-])(v\d+|final|latest|copy|copia|old|prev|previous|backup|bak|new|fix(ed)?|\(\d+\))([\s_.-]|\.|$)/i;
  const suspects = [table.name, ...options.siblings].filter(n =>
    versioned.test(n)
  );

  if (options.siblings.length === 0) {
    return finding(
      10,
      "cant_tell",
      "one file was scanned, so nothing here can tell you what else sits beside it. List the folder and confirm there is one file per dataset"
    );
  }
  if (suspects.length > 0) {
    return finding(
      10,
      "fail",
      `${plural(options.siblings.length + 1, "file")} scanned together and ${
        suspects.length
      } of them carry a version marker in the name`,
      suspects
    );
  }
  return finding(
    10,
    "cant_tell",
    `${plural(
      options.siblings.length + 1,
      "file"
    )} scanned together with no version marker in the names. Confirm each holds a different dataset`,
    [table.name, ...options.siblings]
  );
}

// ---------------------------------------------------------------------------
// Tier 2
// ---------------------------------------------------------------------------

/** 12. Record count against the source's own index. */
function checkRecordCount(table: Table, options: ScanOptions): Finding {
  if (options.expectRows === undefined) {
    return finding(
      12,
      "cant_tell",
      `${plural(
        table.rows.length,
        "record"
      )} in the file. Count what the source's own listing publishes and pass --expect-rows`
    );
  }
  const got = table.rows.length;
  const want = options.expectRows;
  if (got === want)
    return finding(12, "pass", `${got} records, matching the source index`);
  const ratio =
    want === 0 ? "" : ` (${Math.round((got / want) * 100)}% of the source)`;
  return finding(
    12,
    "fail",
    `${got} of ${want} records present${ratio}. ${
      got < want
        ? "Check whether pagination stopped after the first page"
        : "The file has more records than the source lists"
    }`
  );
}

/** 13. Category coverage. */
function checkCategoryCoverage(table: Table, options: ScanOptions): Finding {
  const name = options.categoryColumn;
  if (name === undefined) {
    return finding(
      13,
      "cant_tell",
      "no category column named. Pass --category to count coverage per category"
    );
  }
  const c = columnIndex(table.columns, name);
  if (c === -1) {
    return finding(
      13,
      "cant_tell",
      `no column named "${name}" in the file, so coverage per category cannot be counted`
    );
  }

  const counts = new Map<string, number>();
  for (const row of table.rows) {
    const value = (row[c] ?? "").trim();
    if (value === "") continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const observed = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const listing = observed.map(([v, n]) => `${v}: ${n}`);

  if (!options.expectByCategory || options.expectByCategory.size === 0) {
    return finding(
      13,
      "cant_tell",
      `${plural(observed.length, "category", "categories")} present in "${
        table.columns[c]
      }". Enumerate what the source offers and pass --expect to settle this`,
      listing.slice(0, options.maxExamples * 2)
    );
  }

  const problems: string[] = [];
  for (const [category, want] of options.expectByCategory) {
    const got =
      counts.get(category) ??
      [...counts.entries()].find(
        ([v]) => v.toLowerCase() === category.toLowerCase()
      )?.[1] ??
      0;
    if (got === 0) problems.push(`${category}: absent, source lists ${want}`);
    else if (got !== want) problems.push(`${category}: ${got} of ${want}`);
  }
  const extra = observed.filter(
    ([v]) =>
      ![...options.expectByCategory!.keys()].some(
        k => k.toLowerCase() === v.toLowerCase()
      )
  );
  if (extra.length > 0)
    problems.push(
      `not in the expected set: ${extra
        .map(([v, n]) => `${v} (${n})`)
        .join(", ")}`
    );

  return problems.length === 0
    ? finding(
        13,
        "pass",
        `every expected category present at the expected count (${options.expectByCategory.size} categories)`
      )
    : finding(13, "fail", "category coverage does not reconcile", problems);
}

// ---------------------------------------------------------------------------
// Tier 3
// ---------------------------------------------------------------------------

/** 19. A link where the content itself was asked for. */
function checkLinksInContentFields(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  const hits: string[] = [];
  table.columns.forEach((column, c) => {
    if (index.urlIndexes.includes(c)) return;
    const values = table.rows.map(r => r[c] ?? "").filter(v => v.trim() !== "");
    const urls = values.filter(v => URL_VALUE.test(v));
    if (urls.length > 0) {
      hits.push(
        `${column || `column ${c + 1}`}: ${urls.length} of ${
          values.length
        } values are a bare URL, first is ${trim(urls[0], 60)}`
      );
    }
  });
  return hits.length === 0
    ? finding(
        19,
        "pass",
        "no bare URL found in a field that is not defined to hold a link"
      )
    : finding(
        19,
        "fail",
        `${breadth(
          hits.length,
          "field",
          Math.min(hits.length, options.maxExamples)
        )} ${agree(
          hits.length,
          "holds",
          "hold"
        )} a link where the value was asked for`,
        hits.slice(0, options.maxExamples)
      );
}

/**
 * 20. The value carrying a caption instead of standing alone.
 *
 * Two shapes. The value echoing its own column heading, and the commoner one it
 * missed first time out: the value carrying the *source's* caption, as in
 * "Price (members): 3.500€" under a price field.
 */
const SOURCE_CAPTION = /^\s*(\p{Lu}[^:\n]{2,45}):\s*(\S.*)$/su;

/**
 * True for "Caption: value", false for a title that merely contains a colon.
 *
 * The remainder has to look like a value rather than prose, because titles
 * legitimately read "History: Early Modern Europe" and flagging those
 * would bury the case worth reporting.
 */
function carriesCaption(value: string): boolean {
  const m = SOURCE_CAPTION.exec(value);
  if (m === null) return false;
  const rest = m[2].trim();
  return isNumericish(rest) || (rest.length <= 25 && /\d/.test(rest));
}

function checkLabelEcho(table: Table, options: ScanOptions): Finding {
  // Keyed by column, since a value like "Duration: 3 years" matches both shapes and
  // one defective column should not be counted as two.
  const byColumn = new Map<string, string[]>();
  const note = (column: string, line: string) =>
    byColumn.set(column, [...(byColumn.get(column) ?? []), line]);

  table.columns.forEach((column, c) => {
    const header = normaliseText(column);
    const values = table.rows.map(r => r[c] ?? "").filter(v => v.trim() !== "");
    if (values.length === 0) return;

    if (header.length >= 3) {
      const echoed = values.filter(v => {
        const normal = normaliseText(v);
        return normal !== header && normal.startsWith(`${header} `);
      });
      if (echoed.length > 0) {
        note(
          column,
          `${column}: ${echoed.length} of ${
            values.length
          } values start with the field name, first is ${trim(echoed[0], 60)}`
        );
      }
    }

    // Long prose legitimately contains "Note: …", so only short values count here.
    const captioned = values.filter(v => v.length <= 200 && carriesCaption(v));
    if (
      captioned.length >= 3 ||
      (captioned.length > 0 && captioned.length === values.length)
    ) {
      note(
        column,
        `${column}: ${captioned.length} of ${
          values.length
        } values carry the source's own caption before the value, first is ${trim(
          captioned[0],
          60
        )}`
      );
    }
  });

  const fields = byColumn.size;
  const lines = [...byColumn.values()].flat();
  const shown = Math.min(lines.length, options.maxExamples * 2);
  return fields === 0
    ? finding(
        20,
        "pass",
        "no value repeats its own column heading or carries a caption"
      )
    : finding(
        20,
        "fail",
        `${breadth(fields, "field", shown)} ${agree(
          fields,
          "carries a caption",
          "carry a caption"
        )} that should have been stripped`,
        lines.slice(0, shown)
      );
}

/**
 * 21. A field holding another field's content.
 *
 * Which values belong in which column is a fact about one dataset's schema, not
 * about data QA in general, so the shapes come from `--field-rules` and nothing is
 * built in here. Even with rules the check is only partly mechanical, so it stays on the
 * judgement list either way.
 */
function checkWrongContent(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  const rules = options.fieldRules?.misplacedValues ?? [];
  if (rules.length === 0) {
    return finding(
      21,
      "cant_tell",
      "no field rules given, so which values belong in which column is not known here. Pass --field-rules"
    );
  }

  const problems: string[] = [];
  const inspected: string[] = [];
  for (const rule of rules) {
    const c = findColumn(table, rule.columns);
    if (c < 0) continue;
    const column = table.columns[c] ?? rule.columns[0] ?? "";
    if (!inspected.includes(column)) inspected.push(column);

    const hits: string[] = [];
    let filled = 0;
    for (let row = 0; row < table.rows.length; row++) {
      const value = (table.rows[row]?.[c] ?? "").trim();
      if (value === "") continue;
      filled += 1;
      if (rule.pattern.test(value))
        hits.push(`${index.label(row)}: ${trim(value, 60)}`);
    }
    if (hits.length > 0) {
      problems.push(
        `${column}: ${hits.length} of ${filled} filled values are ${rule.describedAs}, first is ${hits[0]}`
      );
    }
  }

  if (inspected.length === 0) {
    return finding(
      21,
      "cant_tell",
      `none of the columns the field rules name is in this file: ${rules
        .flatMap(r => r.columns)
        .join(", ")}`
    );
  }
  if (problems.length === 0) {
    return finding(
      21,
      "pass",
      `no value in ${inspected.join(
        ", "
      )} is another field's content in a shape the field rules describe`
    );
  }
  const shown = Math.min(problems.length, options.maxExamples * 2);
  return finding(
    21,
    "fail",
    `${breadth(problems.length, "field", shown)} ${agree(
      problems.length,
      "carries",
      "carry"
    )} another field's content`,
    problems.slice(0, shown)
  );
}

/**
 * 22. The category still sitting in the record's name.
 *
 * A name of `Sedan Model X` next to a category of `Sedan` is the shape readers
 * notice first. The test is a comparison between two cells of the same row,
 * so it needs no vocabulary of its own: only which column holds the name and which
 * holds the category, both of which are per-dataset and come from `--field-rules`
 * (or `--category` for the second). A name that does not repeat its own category is
 * left to judgement.
 */
function checkConflatedName(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  const nameColumn = options.fieldRules?.nameColumn;
  const categoryColumn =
    options.fieldRules?.categoryColumn ?? options.categoryColumn;
  if (nameColumn === undefined || categoryColumn === undefined) {
    return finding(
      22,
      "cant_tell",
      "no name column and category column given, so a conflated name cannot be told from a legitimate one. Pass --field-rules"
    );
  }

  const nameIdx = findColumn(table, [nameColumn]);
  const categoryIdx = findColumn(table, [categoryColumn]);
  if (nameIdx < 0 || categoryIdx < 0) {
    const absent = [
      nameIdx < 0 ? nameColumn : null,
      categoryIdx < 0 ? categoryColumn : null
    ].filter(c => c !== null);
    return finding(22, "cant_tell", `not in this file: ${absent.join(", ")}`);
  }

  const hits: string[] = [];
  const noise = options.fieldRules?.nameNoise ?? [];
  const noisy: string[] = [];
  for (let row = 0; row < table.rows.length; row++) {
    const name = (table.rows[row]?.[nameIdx] ?? "").trim();
    const category = (table.rows[row]?.[categoryIdx] ?? "").trim();
    if (name === "") continue;
    const rule = noise.find(r => r.pattern.test(name));
    if (rule)
      noisy.push(
        `${index.label(row)}: ${trim(name, 60)} (${rule.describedAs})`
      );
    // A category shorter than three characters is usually a code, and a code that
    // opens the name is not the conflation this check is about.
    if (category.length < 3) continue;
    if (name.toLowerCase().startsWith(`${category.toLowerCase()} `)) {
      hits.push(`${index.label(row)}: ${trim(name, 60)}`);
    }
  }
  if (hits.length === 0 && noisy.length === 0) {
    return finding(
      22,
      "pass",
      `no ${table.columns[nameIdx]} value starts with its own ${
        table.columns[categoryIdx]
      }${noise.length > 0 ? " or carries a listed name-noise pattern" : ""}`
    );
  }
  const parts = [
    hits.length > 0
      ? `${plural(hits.length, "name")} ${agree(
          hits.length,
          "still carries",
          "carry"
        )} the category`
      : "",
    noisy.length > 0
      ? `${plural(noisy.length, "name")} ${agree(
          noisy.length,
          "carries",
          "carry"
        )} words the field rules strip from names`
      : ""
  ].filter(p => p !== "");
  return finding(
    22,
    "fail",
    parts.join("; "),
    [...hits, ...noisy].slice(0, options.maxExamples)
  );
}

/** What to write instead, per conversion. */
const EXCEL_FIX: Record<ExcelConversion, string> = {
  date: 'write the date in a form Excel does not parse, e.g. "7th of September 2026"',
  time: 'write the time with a word, e.g. "10h00"',
  pair: 'write a range with a word ("5 to 15") and a day and month in words ("30th of June")',
  "leading zero": "keep the zero with a non-numeric form the reader agrees to",
  "long number": "keep it as text with a non-numeric form the reader agrees to",
  scientific: "write it so it does not read as a number in scientific notation",
  formula: "drop or reword the leading =, +, - or @"
};

/**
 * 11. Every value survives opening in Excel.
 *
 * Only runs when the field rules say the file is opened in Excel by hand. There a
 * `07-09-2026` shows as `#####` or `07/09/2026 00:00`, a quantity range `5-15` as a
 * date, and a code loses its leading zero, so the reader sees a defect the file does
 * not contain. The fix is a formula column that writes the value in a form Excel
 * leaves alone, never a change to how the reader opens the file.
 */
function checkExcelConversion(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding | null {
  const rules = options.fieldRules;
  if (!rules?.openedInExcel) return null;
  const skip = new Set(
    (rules.excelSkipColumns ?? []).map(s => s.toLowerCase().trim())
  );
  const byKind = new Map<
    ExcelConversion,
    { cells: number; columns: Set<string> }
  >();
  const hits: string[] = [];
  for (let col = 0; col < table.columns.length; col++) {
    const name = table.columns[col] ?? "";
    if (skip.has(name.toLowerCase().trim()) || index.urlIndexes.includes(col))
      continue;
    for (let row = 0; row < table.rows.length; row++) {
      const value = table.rows[row]?.[col] ?? "";
      const kind = excelConversion(value);
      if (!kind) continue;
      const k = byKind.get(kind) ?? { cells: 0, columns: new Set<string>() };
      k.cells++;
      k.columns.add(name);
      byKind.set(kind, k);
      hits.push(
        `${index.label(row)}: ${name} = "${trim(value.trim(), 40)}" (${kind})`
      );
    }
  }
  if (hits.length === 0)
    return finding(11, "pass", "no cell is in a form Excel converts on open");
  const parts = [...byKind].map(
    ([kind, k]) =>
      `${plural(k.cells, "cell")} read as ${kind} in ${[...k.columns].join(
        ", "
      )}: ${EXCEL_FIX[kind]}`
  );
  return finding(
    11,
    "fail",
    `On open, Excel converts ${breadth(
      hits.length,
      "cell",
      options.maxExamples
    )}. ${parts.join("; ")}`,
    hits.slice(0, options.maxExamples)
  );
}

/**
 * 30. Cells that are copies, not each record's own value.
 *
 * Readers scan a whole column, so a defect fixed only on the rows someone pointed
 * at is still a defect everywhere else. Three shapes: a long text repeated across many rows
 * (a site-wide block captured instead of the page's own), a row whose paired
 * columns mirror each other (`distinctColumnPairs`), and rows that are nearly empty.
 * All three are listed for page checks, not failed: a page can label one figure for both audiences.
 */
const BOILERPLATE_MIN_LENGTH = 40;
const BOILERPLATE_MIN_SHARE = 0.15;
const BOILERPLATE_MIN_ROWS = 5;
const SPARSE_ROW_SHARE = 0.25;

function checkOwnValues(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  const rows = table.rows.length;
  if (rows === 0) return finding(30, "cant_tell", "no records");
  const mirrors: string[] = [];
  const mirrorParts: string[] = [];
  for (const pair of options.fieldRules?.distinctColumnPairs ?? []) {
    const a = columnIndex(table.columns, pair.columns[0]);
    const b = columnIndex(table.columns, pair.columns[1]);
    if (a < 0 || b < 0) continue;
    let n = 0;
    for (let row = 0; row < rows; row++) {
      const va = (table.rows[row]?.[a] ?? "").trim();
      if (va && va === (table.rows[row]?.[b] ?? "").trim()) {
        n++;
        mirrors.push(
          `${index.label(row)}: ${pair.columns[0]} = ${
            pair.columns[1]
          } = "${trim(va, 40)}"`
        );
      }
    }
    if (n)
      mirrorParts.push(
        `${plural(n, "row")} with ${pair.columns[0]} = ${pair.columns[1]} (${
          pair.describedAs
        })`
      );
  }
  const repeated: string[] = [];
  for (let col = 0; col < table.columns.length; col++) {
    if (index.urlIndexes.includes(col)) continue;
    const counts = new Map<string, number>();
    for (const r of table.rows) {
      const v = (r[col] ?? "").trim();
      if (v.length >= BOILERPLATE_MIN_LENGTH)
        counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    for (const [v, n] of counts) {
      if (n >= BOILERPLATE_MIN_ROWS && n / rows >= BOILERPLATE_MIN_SHARE) {
        repeated.push(
          `${table.columns[col]}: the same "${trim(
            v,
            50
          )}" on ${n} of ${rows} rows`
        );
      }
    }
  }
  const sparse: string[] = [];
  const width = options.schema?.length || table.columns.length || 1;
  for (let row = 0; row < rows; row++) {
    const filled = (table.rows[row] ?? []).filter(v => (v ?? "").trim()).length;
    if (filled / width < SPARSE_ROW_SHARE)
      sparse.push(`${index.label(row)}: ${filled} of ${width} fields filled`);
  }
  if (mirrors.length || repeated.length || sparse.length) {
    const parts: string[] = [];
    if (mirrors.length)
      parts.push(
        `Copied values: ${mirrorParts.join(
          "; "
        )}. Open each: keep it in both only where the page labels the figure (or the PDF holds a figure) for that audience`
      );
    if (repeated.length)
      parts.push(
        `${plural(
          repeated.length,
          "long value"
        )} repeated across rows (open 3 of those pages: the page's own value, or a site-wide block?)`
      );
    if (sparse.length)
      parts.push(
        `${plural(sparse.length, "row")} under ${
          SPARSE_ROW_SHARE * 100
        }% filled (open each: another unit's copy of the page, or a hub?)`
      );
    return finding(
      30,
      "cant_tell",
      parts.join("; "),
      [...mirrors, ...repeated, ...sparse].slice(0, options.maxExamples)
    );
  }
  return finding(
    30,
    "pass",
    "no repeated blocks, mirrored columns or near-empty rows"
  );
}

/**
 * 23. One concept written several ways.
 *
 * There is deliberately no cap on how many distinct values a column may hold. The
 * first version only looked at columns with 25 or fewer, computed on the dirty
 * count, so a 51-value taxonomy carrying `LAW` beside `Law` was excluded
 * from the very check that would have caught it, and the run called it clean.
 */
function checkVocabulary(
  table: Table,
  profile: ColumnProfile[],
  options: ScanOptions
): Finding {
  const repeated = profile.filter(
    p => p.filled >= 10 && p.distinct > 1 && p.distinct < p.filled
  );
  if (repeated.length === 0) {
    return finding(
      23,
      "cant_tell",
      "no column repeats a value often enough to read as a vocabulary, so nothing to normalise here"
    );
  }

  const problems: string[] = [];
  for (const p of repeated) {
    const c = table.columns.indexOf(p.column);
    const byNormal = new Map<string, Set<string>>();
    const caps = new Set<string>();
    const mixed = new Set<string>();
    for (const row of table.rows) {
      const value = (row[c] ?? "").trim();
      if (value === "") continue;
      byNormal.set(
        normaliseVocab(value),
        (byNormal.get(normaliseVocab(value)) ?? new Set()).add(value)
      );
      if (isAllCaps(value)) caps.add(value);
      else if (/\p{L}/u.test(value)) mixed.add(value);
    }

    const collisions = [...byNormal.values()].filter(s => s.size > 1);
    if (collisions.length > 0) {
      problems.push(
        `${p.column}: ${p.distinct} distinct values, ${
          collisions.length
        } of them the same value written more than one way (${collisions
          .slice(0, 3)
          .map(s => [...s].map(v => `"${v}"`).join(" = "))
          .join("; ")})`
      );
    }
    // Two naming conventions in one column, which sorts and pivots as two vocabularies
    // even where no two values collide exactly.
    if (caps.size >= 2 && mixed.size >= 2) {
      problems.push(
        `${p.column}: two conventions in one column, ${
          caps.size
        } values in capitals (${[...caps]
          .slice(0, 2)
          .map(v => `"${v}"`)
          .join(", ")}) beside ${mixed.size} not (${[...mixed]
          .slice(0, 2)
          .map(v => `"${v}"`)
          .join(", ")})`
      );
    }
  }

  return problems.length === 0
    ? finding(
        23,
        "pass",
        `${plural(
          repeated.length,
          "repeating field"
        )} checked, no case, accent or plural variants and no mixed capitalisation`
      )
    : finding(
        23,
        "fail",
        `the same value is written more than one way, in ${breadth(
          problems.length,
          "column reading",
          Math.min(problems.length, options.maxExamples * 2)
        )}`,
        problems.slice(0, options.maxExamples * 2)
      );
}

/**
 * 24. Values that stop mid-list.
 *
 * Two things this deliberately does not treat as truncation, because both produced
 * false findings on real files. A trailing list delimiter, which some sources
 * put after every item including the last. And a run of values at the
 * column maximum that are all the same string, which is a repeated constant rather
 * than a cap: 178 rows sharing one 50-character application URL tripped it, and the
 * URL resolved.
 */
function checkTruncation(
  table: Table,
  profile: ColumnProfile[],
  options: ScanOptions
): Finding {
  const problems: string[] = [];
  table.columns.forEach((column, c) => {
    const values = table.rows.map(r => r[c] ?? "").filter(v => v.trim() !== "");
    if (values.length === 0) return;
    const cut = values.filter(v =>
      /(…|\.\.\.|,|\bund\b|\band\b|\by\b|\be\b)\s*$/.test(v.trim())
    );
    const cap = profile.find(p => p.column === column)?.maxLength ?? 0;
    const atCap = cap >= 40 ? values.filter(v => v.length === cap) : [];
    const distinctAtCap = new Set(atCap).size;

    if (cut.length > 0) {
      problems.push(
        `${column}: ${plural(cut.length, "value")} ${agree(
          cut.length,
          "ends",
          "end"
        )} mid-list, first is ${trim(cut[0], 60)}`
      );
    }
    if (atCap.length >= 3 && distinctAtCap >= 3) {
      problems.push(
        `${column}: ${distinctAtCap} different values all stop at exactly ${cap} characters, which is the shape of a cap. Check them against the source, since a source can publish a truncated string itself`
      );
    }
  });
  return problems.length === 0
    ? finding(24, "pass", "no truncation signature found")
    : finding(
        24,
        "fail",
        `values look cut short, in ${breadth(
          problems.length,
          "column reading",
          Math.min(problems.length, options.maxExamples)
        )}`,
        problems.slice(0, options.maxExamples)
      );
}

/** 25. A label field holding a paragraph. */
function checkLengthOutliers(
  table: Table,
  profile: ColumnProfile[],
  index: Indexed,
  options: ScanOptions
): Finding {
  const problems: string[] = [];
  for (const p of profile) {
    if (p.filled === 0 || p.medianLength === 0) continue;
    const threshold = Math.max(p.medianLength * 8, 200);
    if (p.maxLength <= threshold) continue;
    const c = table.columns.indexOf(p.column);
    const rows = table.rows
      .map((r, i) => ({ i, len: (r[c] ?? "").length }))
      .filter(x => x.len > threshold);
    // Count them all, then name a few. Slicing before counting understates the note.
    problems.push(
      `${p.column}: median ${p.medianLength} chars, ${plural(
        rows.length,
        "value"
      )} over ${threshold} (longest ${p.maxLength}). ${rows
        .slice(0, options.maxExamples)
        .map(x => index.label(x.i))
        .join("; ")}`
    );
  }
  return problems.length === 0
    ? finding(
        25,
        "pass",
        "no column holds a value far longer than the rest of its column"
      )
    : finding(
        25,
        "fail",
        `length outliers in ${breadth(
          problems.length,
          "column",
          Math.min(problems.length, options.maxExamples)
        )}, usually a selector that grabbed the container`,
        problems.slice(0, options.maxExamples)
      );
}

/** 27. Newlines and padding inside cells. */
function checkWhitespace(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  let newlines = 0;
  let padded = 0;
  let nbsp = 0;
  let doubled = 0;
  const examples: string[] = [];

  table.rows.forEach((row, r) => {
    row.forEach((value, c) => {
      if (value === "") return;
      const kinds: string[] = [];
      if (/[\r\n]/.test(value)) {
        newlines += 1;
        kinds.push("newline inside the value");
      }
      if (value !== value.trim()) {
        padded += 1;
        kinds.push("leading or trailing whitespace");
      }
      if (/\u00a0/.test(value)) {
        nbsp += 1;
        kinds.push("non-breaking space");
      }
      if (/\S {2,}\S/.test(value)) {
        doubled += 1;
        kinds.push("run of spaces");
      }
      if (kinds.length > 0 && examples.length < options.maxExamples) {
        examples.push(
          `${table.columns[c] || `column ${c + 1}`} · ${index.label(
            r
          )}: ${kinds.join(", ")}`
        );
      }
    });
  });

  const parts: string[] = [];
  if (newlines > 0)
    parts.push(
      `${plural(newlines, "cell")} ${agree(newlines, "contains", "contain")} a line break`
    );
  if (padded > 0)
    parts.push(
      `${plural(padded, "cell")} ${agree(padded, "carries", "carry")} leading or trailing whitespace`
    );
  if (nbsp > 0)
    parts.push(`${plural(nbsp, "cell")} contain a non-breaking space`);
  if (doubled > 0)
    parts.push(`${plural(doubled, "cell")} contain a run of spaces`);

  return parts.length === 0
    ? finding(
        27,
        "pass",
        "no stray line breaks, padding or non-breaking spaces"
      )
    : finding(27, "fail", parts.join(", "), examples);
}

// ---------------------------------------------------------------------------
// Tier 4
// ---------------------------------------------------------------------------

/** 32. URLs that will not survive, before anything is resolved over the network. */
function checkUrlShapes(
  table: Table,
  index: Indexed,
  options: ScanOptions
): Finding {
  if (index.urlIndexes.length === 0) {
    return finding(
      32,
      "cant_tell",
      "no URL column found in the file, so source locations cannot be checked. Pass --url-column"
    );
  }
  const expiring: string[] = [];
  const malformed: string[] = [];
  const distinct = new Set<string>();

  table.rows.forEach((row, r) => {
    for (const u of index.urlIndexes) {
      const value = (row[u] ?? "").trim();
      if (value === "") continue;
      distinct.add(value);
      try {
        new URL(value);
      } catch {
        malformed.push(`${index.label(r)}: ${trim(value, 60)}`);
        continue;
      }
      if (EXPIRING_URL_PARAM.test(value))
        expiring.push(`${index.label(r)}: ${trim(value, 60)}`);
    }
  });

  const parts: string[] = [];
  if (malformed.length > 0) {
    parts.push(
      `${plural(malformed.length, "URL")} ${agree(
        malformed.length,
        "is",
        "are"
      )} not a valid absolute URL`
    );
  }
  if (expiring.length > 0) {
    parts.push(
      `${plural(expiring.length, "URL")} ${agree(
        expiring.length,
        "carries",
        "carry"
      )} a session or campaign parameter that will expire`
    );
  }
  // A year or season in the path is deliberately not reported. It reads as a
  // rollover risk and is not actionable: the source often publishes no stable URL to
  // point at instead, so the finding costs the reader a decision and offers no fix.
  // Only a URL that fails to resolve is a finding, which is
  // --check-urls, not a prediction from the string.
  const examples = [...malformed, ...expiring].slice(0, options.maxExamples);
  if (parts.length === 0) {
    return finding(
      32,
      "cant_tell",
      `${distinct.size} distinct URLs, all well formed and none carrying an expiring parameter. Resolving them needs --check-urls`
    );
  }
  return finding(32, "fail", parts.join(", "), examples);
}

/** 31, the mechanical half: did the file actually change. */
export function compareToPrevious(
  previous: Table,
  current: Table,
  options: ScanOptions
): Finding {
  const index = indexTable(current, options);
  const keyOf = (table: Table, row: string[]): string => {
    const keys =
      options.keys.length > 0 ? options.keys : [table.columns[0] ?? ""];
    return keys
      .map(k => {
        const c = columnIndex(table.columns, k);
        return c === -1 ? "" : (row[c] ?? "").trim().toLowerCase();
      })
      .join("\u0000");
  };

  const before = new Map(previous.rows.map(r => [keyOf(previous, r), r]));
  const after = new Map(current.rows.map(r => [keyOf(current, r), r]));

  const added = [...after.keys()].filter(k => !before.has(k));
  const removed = [...before.keys()].filter(k => !after.has(k));

  const shared = current.columns.filter(c =>
    previous.columns.some(p => sameColumnName(p, c))
  );
  const changedByColumn = new Map<string, number>();
  for (const [key, row] of after) {
    const old = before.get(key);
    if (!old) continue;
    for (const column of shared) {
      const ci = current.columns.indexOf(column);
      const pi = columnIndex(previous.columns, column);
      if ((row[ci] ?? "") !== (old[pi] ?? "")) {
        changedByColumn.set(column, (changedByColumn.get(column) ?? 0) + 1);
      }
    }
  }

  const columnsAdded = current.columns.filter(
    c => !previous.columns.some(p => sameColumnName(p, c))
  );
  const columnsGone = previous.columns.filter(
    p => !current.columns.some(c => sameColumnName(c, p))
  );
  const totalChanged = [...changedByColumn.values()].reduce((a, b) => a + b, 0);

  if (
    added.length === 0 &&
    removed.length === 0 &&
    totalChanged === 0 &&
    columnsAdded.length === 0 &&
    columnsGone.length === 0
  ) {
    return finding(
      31,
      "fail",
      `this file is identical to ${previous.name}: same columns, same ${current.rows.length} records, no cell changed. Whatever the re-export was meant to fix did not reach the file`
    );
  }

  const notes: string[] = [];
  if (columnsAdded.length > 0)
    notes.push(`columns added: ${columnsAdded.join(", ")}`);
  if (columnsGone.length > 0)
    notes.push(`columns removed: ${columnsGone.join(", ")}`);
  if (added.length > 0) notes.push(`${plural(added.length, "record")} added`);
  if (removed.length > 0)
    notes.push(`${plural(removed.length, "record")} removed`);
  for (const [column, n] of [...changedByColumn.entries()].sort(
    (a, b) => b[1] - a[1]
  )) {
    notes.push(`${column}: ${plural(n, "value")} changed`);
  }
  const untouched = shared.filter(c => !changedByColumn.has(c));
  if (untouched.length > 0)
    notes.push(`unchanged in every record: ${untouched.join(", ")}`);

  return finding(
    31,
    "cant_tell",
    `the file did change against ${previous.name}. Read the changes below against what the fix was meant to do: a diff cannot tell you whether the right things changed, and any change nobody asked for is a blocker until explained`,
    notes.slice(0, options.maxExamples * 3)
  );
}

// ---------------------------------------------------------------------------
// The checks a script cannot settle
// ---------------------------------------------------------------------------

/**
 * Checks whose mechanical finding only covers some shapes. The field rules name a
 * few known-bad shapes per column; every other way a field can hold the wrong
 * content still needs the source open, so 21 and 22 stay on the judgement list
 * whether they passed or failed. Check 16's date scan is the same kind of partial:
 * a clean scan only says the cell is not a spreadsheet serial, not that the unit
 * matches the source's label.
 */
const PARTIAL_MECHANICAL = new Set([16, 21, 22]);

/** The judgement list minus anything a finding already covers, so nothing is listed twice. */
export function judgementFor(
  result: ScanResult,
  findings: Finding[]
): Judgement[] {
  return result.judgement.filter(j => {
    if (PARTIAL_MECHANICAL.has(j.check)) return true;
    return !findings.some(f => f.check === j.check);
  });
}

function judgementList(
  table: Table,
  profile: ColumnProfile[],
  index: Indexed
): Judgement[] {
  const sparse = profile
    .filter(p => p.filled > 0 && p.fillRate < 0.5)
    .map(p => p.column);
  const mixed = profile.filter(
    p => p.flags.length > 0 && !p.flags.includes("read as a link column")
  );
  const controlled = profile.filter(
    p => p.filled >= 10 && p.distinct > 1 && p.distinct <= 25
  );
  const urlColumns = index.urlIndexes.map(i => table.columns[i]);

  const at = (numbers: number[], pointer: string): Judgement[] =>
    numbers.map(n => ({ check: n, title: CHECKS[n].title, pointer }));

  return [
    ...at(
      [1, 2],
      "open the file the reader will actually open, then confirm the robot, site and inputs behind it are the ones that were asked for"
    ),
    ...at(
      [9],
      "confirm the language selector state, then spot-check a text field that differs between variants"
    ),
    {
      check: 14,
      title: CHECKS[14].title,
      pointer:
        sparse.length > 0
          ? `open records end to end where these are blank: ${sparse
              .slice(0, 6)
              .join(", ")}`
          : "open two or three records end to end anyway, through expand controls, tabs and same-site pages one or two clicks deeper"
    },
    {
      check: 16,
      title: CHECKS[16].title,
      pointer:
        mixed.length > 0
          ? `read the source's own label for: ${mixed
              .slice(0, 6)
              .map(p => `${p.column} (${p.flags.join("; ")})`)
              .join(", ")}`
          : "read the source's own wording for every numeric or dated field"
    },
    ...at(
      [15],
      "count the records the request named per segment (per bulk run input, per site, per category) and report filled over requested for each"
    ),
    ...at(
      [17, 18],
      "confirm the expected rule, then check it holds on the records with the most variants"
    ),
    {
      check: 21,
      title: CHECKS[21].title,
      pointer:
        mixed.length > 0
          ? `read down: ${mixed
              .slice(0, 6)
              .map(p => p.column)
              .join(", ")}`
          : "read down every column and ask whether every value is the same kind of thing"
    },
    {
      check: 22,
      title: CHECKS[22].title,
      pointer:
        controlled.length > 0
          ? `category-shaped fields: ${controlled
              .slice(0, 6)
              .map(p => p.column)
              .join(", ")}`
          : ""
    },
    {
      check: 26,
      title: CHECKS[26].title,
      pointer:
        urlColumns.length > 0
          ? `values inferable from the path in ${urlColumns.join(", ")}`
          : ""
    },
    ...at(
      [28],
      "ask which fields constrain each other (a total and its parts, a start and an end, a flag and the field it gates) and test each rule on every row"
    ),
    ...at(
      [29],
      "for every field reported as not published, check the source's own index or catalogue first, then a detail page"
    ),
    // 31 is always in the report: here when --compare-to was not passed, and as a
    // finding that is never a pass when it was. A diff shows what moved, never whether
    // the right things moved.
    {
      check: 31,
      title: CHECKS[31].title,
      pointer:
        "if this file replaces an earlier one, pass --compare-to <previous file> and read every changed column against what the fix was meant to do"
    }
  ];
}

/** Records worth opening by hand, and why each one was picked. */
function suggestSample(
  table: Table,
  profile: ColumnProfile[],
  index: Indexed
): string[] {
  const out: string[] = [];
  const seen = new Set<number>();
  const add = (row: number, why: string) => {
    if (row < 0 || seen.has(row) || out.length >= 8) return;
    seen.add(row);
    out.push(`${index.label(row)} · ${why}`);
  };

  // Where a list would be longest, and where a value is an outlier.
  for (const p of profile
    .filter(x => x.maxLength > 0)
    .sort((a, b) => b.maxLength - a.maxLength)
    .slice(0, 3)) {
    const c = table.columns.indexOf(p.column);
    const row = table.rows.findIndex(r => (r[c] ?? "").length === p.maxLength);
    add(
      row,
      `longest ${p.column} (${p.maxLength} chars), so the place truncation would show`
    );
  }

  // Where the file is sparsest, since that is check 14's sample.
  for (const p of profile
    .filter(x => x.filled > 0 && x.fillRate < 0.5)
    .slice(0, 3)) {
    const c = table.columns.indexOf(p.column);
    const row = table.rows.findIndex(r => (r[c] ?? "").trim() === "");
    add(row, `${p.column} blank here and filled on ${p.filled} other records`);
  }

  // The rarest value of each controlled field, where a variant rule tends to slip.
  for (const p of profile
    .filter(x => x.filled >= 10 && x.distinct > 1 && x.distinct <= 25)
    .slice(0, 2)) {
    const c = table.columns.indexOf(p.column);
    const counts = new Map<string, number>();
    for (const row of table.rows) {
      const v = (row[c] ?? "").trim();
      if (v !== "") counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const rarest = [...counts.entries()].sort((a, b) => a[1] - b[1])[0];
    if (rarest) {
      add(
        table.rows.findIndex(r => (r[c] ?? "").trim() === rarest[0]),
        `only ${plural(rarest[1], "record")} carry ${p.column} = "${rarest[0]}"`
      );
    }
  }

  return out;
}

export function scan(table: Table, options: ScanOptions): ScanResult {
  const index = indexTable(table, options);
  const profile = profileColumns(table, index);

  const findings: Finding[] = [
    checkEmptyColumns(table, profile, options),
    checkSchema(table, options),
    checkInternalColumns(table, options),
    checkNavigationRows(table, index, options),
    checkDuplicates(table, index, options),
    checkEncoding(table, index, options),
    checkOneFile(table, options),
    checkRecordCount(table, options),
    checkCategoryCoverage(table, options),
    checkLinksInContentFields(table, index, options),
    checkLabelEcho(table, options),
    checkWrongContent(table, index, options),
    checkConflatedName(table, index, options),
    checkVocabulary(table, profile, options),
    checkTruncation(table, profile, options),
    checkLengthOutliers(table, profile, index, options),
    checkWhitespace(table, index, options),
    checkUrlShapes(table, index, options)
  ];
  findings.push(checkOwnValues(table, index, options));
  const excel = checkExcelConversion(table, index, options);
  if (excel) findings.push(excel);

  const judgement = judgementList(table, profile, index);
  // Check 11 is opt-in. When it did not run, say so, or the report reads as if all
  // 32 checks were covered.
  if (!excel) {
    judgement.push({
      check: 11,
      title: CHECKS[11].title,
      pointer:
        "not run: it applies only when the file will be opened in Excel by hand. Ask, and set openedInExcel in --field-rules if so"
    });
  }

  return {
    findings: findings.sort((a, b) => a.check - b.check),
    judgement: judgement.sort((a, b) => a.check - b.check),
    profile,
    sample: suggestSample(table, profile, index)
  };
}
