/**
 * Readers that turn an exported file into one shape: a header row and string cells.
 *
 * Everything downstream compares cells as text, because that is what the reader
 * sees. Numbers are not coerced, so a price of "1.234,00" stays exactly as written
 * and the decimal-separator check has something to find.
 *
 * XLSX is read directly rather than shelled out to a converter, since the agent box
 * has none. It is a zip of XML, and node:zlib inflates it.
 */

import { inflateRawSync } from "node:zlib";
import { basename, extname } from "node:path";

export type Format = "csv" | "tsv" | "json" | "jsonl" | "xlsx";

export interface Table {
  path: string;
  name: string;
  format: Format;
  columns: string[];
  /** One entry per record. Short rows are padded, so `rows[r][c]` is always defined. */
  rows: string[][];
  /** Parse-level observations worth reporting: a BOM, ragged rows, the sheet read. */
  notes: string[];
}

const DELIMITERS = [",", ";", "\t", "|"] as const;

/** Splits one delimited line, respecting RFC 4180 quoting. Also used for sniffing. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < text.length) {
    const ch = text[i];

    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"' && field === "") {
      quoted = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      endField();
      i += 1;
      continue;
    }
    if (ch === "\r") {
      // A lone \r is a line break too, which is what an old Mac export produces.
      if (text[i + 1] === "\n") i += 1;
      endRow();
      i += 1;
      continue;
    }
    if (ch === "\n") {
      endRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }

  // A trailing newline should not create a phantom record.
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

/** Picks the delimiter that yields the most fields on the first non-empty line. */
export function sniffDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find(l => l.trim() !== "") ?? "";
  let best = ",";
  let bestCount = 0;
  for (const d of DELIMITERS) {
    const count = parseDelimited(firstLine, d)[0]?.length ?? 0;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'"
};

export function decodeXml(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      return String.fromCodePoint(parseInt(body.slice(2), 16));
    }
    if (body.startsWith("#"))
      return String.fromCodePoint(parseInt(body.slice(1), 10));
    return XML_ENTITIES[body] ?? whole;
  });
}

/** The entries of a zip archive, keyed by name. Reads the central directory. */
export function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();

  // The end-of-central-directory record is last, after a comment of unknown length.
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 0xffff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1)
    throw new Error("not a zip archive (no end-of-central-directory record)");

  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);

  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    // Sizes come from the central directory: the local header may carry zeros and
    // defer them to a data descriptor after the payload.
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const raw = buf.subarray(start, start + compressedSize);

    if (method === 0) out.set(name, Buffer.from(raw));
    else if (method === 8) out.set(name, inflateRawSync(raw));
    else
      throw new Error(`${name}: unsupported zip compression method ${method}`);
  }
  return out;
}

/** `A1` style reference to a zero-based column index. */
export function columnIndex(ref: string): number {
  const letters = /^([A-Z]+)/.exec(ref.toUpperCase())?.[1] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  const si = /<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = si.exec(xml)) !== null) {
    const body = m[1] ?? "";
    // Rich text splits one string across several <t> runs, so concatenate them.
    const parts: string[] = [];
    const t = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = t.exec(body)) !== null) parts.push(decodeXml(tm[1]));
    out.push(parts.join(""));
  }
  return out;
}

interface SheetRef {
  name: string;
  path: string;
}

function sheetRefs(entries: Map<string, Buffer>): SheetRef[] {
  const workbook = entries.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const rels =
    entries.get("xl/_rels/workbook.xml.rels")?.toString("utf8") ?? "";

  const target = new Map<string, string>();
  const rel = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  let rm: RegExpExecArray | null;
  while ((rm = rel.exec(rels)) !== null) {
    const path = rm[2].replace(/^\/?xl\//, "").replace(/^\//, "");
    target.set(rm[1], `xl/${path}`);
  }

  const out: SheetRef[] = [];
  const sheet = /<sheet\b[^>]*\/?>/g;
  let sm: RegExpExecArray | null;
  let i = 0;
  while ((sm = sheet.exec(workbook)) !== null) {
    i += 1;
    const tag = sm[0];
    const name = decodeXml(/name="([^"]*)"/.exec(tag)?.[1] ?? `Sheet${i}`);
    const rid = /r:id="([^"]+)"/.exec(tag)?.[1];
    const path = (rid && target.get(rid)) || `xl/worksheets/sheet${i}.xml`;
    if (entries.has(path)) out.push({ name, path });
  }
  if (out.length === 0) {
    for (const key of entries.keys()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/.test(key))
        out.push({ name: key, path: key });
    }
  }
  return out;
}

function readXlsx(path: string, buf: Buffer, wanted?: string): Table {
  const entries = unzip(buf);
  const strings = sharedStrings(
    entries.get("xl/sharedStrings.xml")?.toString("utf8") ?? ""
  );
  const sheets = sheetRefs(entries);
  if (sheets.length === 0)
    throw new Error("no worksheet found in the workbook");

  const chosen = wanted
    ? sheets.find(s => s.name.toLowerCase() === wanted.toLowerCase())
    : sheets[0];
  if (!chosen) {
    throw new Error(
      `no sheet named "${wanted}". Sheets: ${sheets
        .map(s => s.name)
        .join(", ")}`
    );
  }

  const xml = entries.get(chosen.path)!.toString("utf8");
  const grid: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(xml)) !== null) {
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rm[1] ?? "")) !== null) {
      const attrs = cm[1] ?? "";
      const body = cm[2] ?? "";
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? "n";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      let value = "";

      if (type === "s") {
        const idx = Number(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "-1");
        value = strings[idx] ?? "";
      } else if (type === "inlineStr") {
        const parts: string[] = [];
        const t = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = t.exec(body)) !== null) parts.push(decodeXml(tm[1]));
        value = parts.join("");
      } else {
        value = decodeXml(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
      }

      const at = ref ? columnIndex(ref) : cells.length;
      while (cells.length < at) cells.push("");
      cells[at] = value;
    }
    grid.push(cells);
  }

  const notes = [`read sheet "${chosen.name}" of ${sheets.length}`];
  if (sheets.length > 1) {
    notes.push(
      `other sheets present: ${sheets
        .filter(s => s !== chosen)
        .map(s => s.name)
        .join(", ")}`
    );
  }
  notes.push(
    "dates and numbers come through as stored values, so a date column may read as a serial number"
  );

  return finish(path, "xlsx", grid, notes);
}

function flatten(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function readJsonRecords(path: string, text: string, jsonl: boolean): Table {
  const records: Record<string, unknown>[] = [];

  if (jsonl) {
    for (const line of text.split(/\r?\n/)) {
      if (line.trim() === "") continue;
      records.push(JSON.parse(line));
    }
  } else {
    const parsed = JSON.parse(text) as unknown;
    let list: unknown = parsed;
    if (!Array.isArray(parsed) && parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      // Exports wrap the records in one of a handful of keys.
      list = ["data", "rows", "items", "records", "results", "capturedLists"]
        .map(k => obj[k])
        .find(v => Array.isArray(v)) ??
        // A single captured list arrives as { <name>: [ ... ] }.
        Object.values(obj).find(v => Array.isArray(v)) ?? [parsed];
    }
    if (!Array.isArray(list))
      throw new Error("no array of records found in the JSON");
    for (const r of list) {
      records.push(
        r !== null && typeof r === "object" && !Array.isArray(r)
          ? (r as Record<string, unknown>)
          : { value: r }
      );
    }
  }

  const columns: string[] = [];
  for (const r of records)
    for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);

  const grid = [columns, ...records.map(r => columns.map(c => flatten(r[c])))];
  return finish(path, jsonl ? "jsonl" : "json", grid, []);
}

/** Splits a grid into header plus padded rows, and records what looked off. */
function finish(
  path: string,
  format: Format,
  grid: string[][],
  notes: string[]
): Table {
  const nonEmpty = grid.filter(r => r.some(c => c !== ""));
  const header = nonEmpty[0] ?? [];
  // Reduce rather than spread: `Math.max(...rows)` passes one argument per row and
  // throws RangeError past about 125k of them, which main() then reports as a file
  // that will not open. That is a blocker-grade finding against a fine file, and
  // row counts in that range are normal here.
  const width = nonEmpty.reduce(
    (widest, row) => Math.max(widest, row.length),
    header.length
  );

  const columns = Array.from({ length: width }, (_, i) =>
    (header[i] ?? "").trim()
  );
  const blankHeaders = columns.filter(c => c === "").length;
  if (blankHeaders > 0) notes.push(`${blankHeaders} header cell(s) are blank`);

  const rows = nonEmpty
    .slice(1)
    .map(r => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  const ragged = nonEmpty.slice(1).filter(r => r.length !== width).length;
  if (ragged > 0)
    notes.push(
      `${ragged} row(s) have a different field count from the header (${width})`
    );

  // Spreadsheets often carry a title above the header, which would make every column
  // name wrong and every check with it. Say so rather than reporting the fallout.
  const headerCells = columns.filter(c => c !== "").length;
  if (width > 2 && headerCells === 1 && rows.length > 0) {
    notes.push(
      "the first row has one populated cell, so it may be a title rather than the header row"
    );
  }

  const skipped = grid.length - nonEmpty.length;
  if (skipped > 0) notes.push(`${skipped} completely blank line(s) ignored`);

  return { path, name: basename(path), format, columns, rows, notes };
}

/** Reads one data file. `sheet` applies to XLSX only. */
export function readTable(path: string, buf: Buffer, sheet?: string): Table {
  const ext = extname(path).toLowerCase();

  if (ext === ".xlsx" || ext === ".xlsm") return readXlsx(path, buf, sheet);

  let text = buf.toString("utf8");
  const notes: string[] = [];
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
    notes.push("file starts with a byte-order mark");
  }

  if (ext === ".jsonl" || ext === ".ndjson")
    return withNotes(readJsonRecords(path, text, true), notes);
  if (ext === ".json")
    return withNotes(readJsonRecords(path, text, false), notes);

  const delimiter = ext === ".tsv" ? "\t" : sniffDelimiter(text);
  if (ext !== ".csv" && ext !== ".tsv" && ext !== ".txt") {
    notes.push(`unknown extension "${ext || "none"}", read as delimited text`);
  }
  if (delimiter !== ",")
    notes.push(
      `delimiter read as ${delimiter === "\t" ? "tab" : `"${delimiter}"`}`
    );

  const table = finish(
    path,
    delimiter === "\t" ? "tsv" : "csv",
    parseDelimited(text, delimiter),
    notes
  );
  return table;
}

function withNotes(table: Table, notes: string[]): Table {
  table.notes.unshift(...notes);
  return table;
}
