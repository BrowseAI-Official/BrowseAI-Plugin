/**
 * The primitives the checks are built from: what counts as a number, what counts as
 * the same value written twice, which columns are internal, and the per-column
 * profile every check reads.
 *
 * These are separated from the checks themselves because they are the part worth
 * arguing about. A pattern that is too eager here produces a finding on a clean
 * file, and a checker that cries wolf gets ignored, so each one is pinned by a test.
 */

import type { Table } from "./table.ts";

export interface ColumnProfile {
  column: string;
  filled: number;
  fillRate: number;
  distinct: number;
  medianLength: number;
  maxLength: number;
  numericShare: number;
  flags: string[];
}

/** One column, and the shape of value that does not belong in it. Check 21. */
export interface MisplacedValueRule {
  /** Column names this applies to. The first one present in the file is the one read. */
  columns: string[];
  /** A filled cell matching this holds content that belongs in a different field. */
  pattern: RegExp;
  /** What such a value actually is, so the finding can say so. */
  describedAs: string;
}

/**
 * The per-dataset half of checks 11, 21, 22 and 30.
 *
 * Which values belong in which column, and which column holds the record's own
 * name, are facts about one dataset's schema rather than about data QA in general,
 * so they are supplied per run. Nothing here is built into the scanner.
 */
export interface FieldRules {
  /** Column holding the record's own name, for check 22. */
  nameColumn?: string;
  /** Column holding its category, for check 22. Falls back to `--category`. */
  categoryColumn?: string;
  /** Values that do not belong in the column they were found in, for check 21. */
  misplacedValues: MisplacedValueRule[];
  /**
   * Words a name must not carry, for check 22: type words, edition tags, years,
   * partner lists. Matched against `nameColumn` only.
   */
  nameNoise?: { pattern: RegExp; describedAs: string }[];
  /**
   * The file is opened in Excel by hand (double-click, or Data > From Text/CSV).
   * Turns on check 11, which fails any cell Excel would convert on open.
   */
  openedInExcel?: boolean;
  /** Columns check 11 leaves alone, e.g. a column the reader wants as an Excel date. */
  excelSkipColumns?: string[];
  /**
   * Column pairs that must not mirror each other, for check 30: a row with the same
   * value in both was copied, e.g. a member price written into the non-member column.
   */
  distinctColumnPairs?: { columns: [string, string]; describedAs: string }[];
}

export interface ScanOptions {
  /** The expected schema, in order. Absent means check 4 cannot be settled. */
  schema?: string[];
  /** Natural key columns. Absent means the first column is treated as the identifier. */
  keys: string[];
  /** Columns defined to hold a link. Absent means they are detected by name. */
  urlColumns?: string[];
  expectRows?: number;
  categoryColumn?: string;
  expectByCategory?: Map<string, number>;
  /**
   * Fields already recorded as not published by this source, per check 14. An empty
   * column named here is expected rather than a blocker, which is what stops every
   * run re-reporting the same known gap.
   */
  notPublished?: string[];
  /**
   * Per-dataset column rules for checks 21 and 22. Absent means neither can be
   * settled mechanically and both go to the judgement list.
   */
  fieldRules?: FieldRules;
  maxExamples: number;
  /** Names of the other files scanned alongside this one, for check 10. */
  siblings: string[];
}

/** Column names that only make sense to the extraction pipeline, or that carry its state. */
export const INTERNAL_COLUMN = [
  /^_/,
  /^unnamed(:|_|\s|$)/i,
  /^(row|rownum|row_num|row_number|row_id|index|idx|position|pos|ordinal|seq)$/i,
  /^(page|page_num|page_number|pagination|paginate)$/i,
  /(^|[\s_.-])(debug|internal|scratch|tmp|temp|todo|test)([\s_.-]|$)/i,
  /(origin|source|scrape[d]?|capture[d]?|extraction)[\s_.-]*(url|uri|link|at|time|date)/i,
  /^(robot|robot_id|robotid|task_id|taskid|run_id|runid|bulk_run|job_id)$/i
];

export const URL_COLUMN_NAME =
  /(^|[\s_.-])(url|uri|link|href|permalink|website|webpage)([\s_.-]|$)/i;

/**
 * How every path in this scanner decides that a header is the name it was given.
 *
 * Case and surrounding space only. Column names are identical across file formats
 * as long as they all come from table exports, so a CSV header and a JSON key
 * carry the same string and there is nothing to fold between them. Check 4, `--key` and the field-rule lookup all go through this, so
 * they cannot reach different verdicts on the same header.
 */
export function sameColumnName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Position of the first column called `name`, or -1. The one lookup every check uses. */
export function columnIndex(columns: string[], name: string): number {
  return columns.findIndex(c => sameColumnName(c, name));
}

/** A column defined to hold a link. Matched against the header as written. */
export function isLinkColumnName(name: string): boolean {
  return URL_COLUMN_NAME.test(name);
}

/** True for a value written entirely in capitals, ignoring digits and punctuation. */
export function isAllCaps(value: string): boolean {
  const letters = value.replace(/[^\p{L}]/gu, "");
  return letters.length >= 3 && letters === letters.toUpperCase();
}
export const URL_VALUE = /^\s*(https?:\/\/|www\.)\S+\s*$/i;
export const EXPIRING_URL_PARAM =
  /[?&](utm_[a-z]+|session|sessionid|sid|jsessionid|token|access_token|ticket|phpsessid)=/i;

/**
 * A URL that looks like a filtered listing rather than a record.
 *
 * Deliberately narrow: plenty of sources address real detail pages through a query
 * string (`?cp=023`, `?id=41`), so flagging any query at all failed check 6 on whole
 * files that were fine.
 */
export const FILTER_SHAPED_URL =
  /[?&](q|s|search|query|filter[a-z_]*|page|paged|sort|order|tab|view)=/i;

const CURRENCY = /[€$£¥₽₹]|\b(EUR|USD|GBP|CHF)\b/;

const MOJIBAKE = [
  {
    pattern: /[ÃÂÐÑ][\u0080-\u00bf]/u,
    label: "UTF-8 read as Latin-1 (for example Ã© for é)"
  },
  { pattern: /â€/u, label: "UTF-8 punctuation read as Latin-1 (â€™, â€œ)" },
  {
    pattern: /\ufffd/u,
    label: "replacement character, the original byte is gone"
  },
  { pattern: /ï»¿/u, label: "byte-order mark decoded as text" }
];

/** True for a figure as written, so thousands separators and currency do not disqualify it. */
export function isNumericish(value: string): boolean {
  const stripped = value
    .replace(CURRENCY, "")
    .replace(/[\s\u00a0]/g, "")
    .replace(/%$/, "");
  if (stripped === "") return false;
  return /^[+-]?(\d{1,3}([.,\u2019']\d{3})+|\d+)([.,]\d+)?$/.test(stripped);
}

/** Case, accent and punctuation insensitive form, with word boundaries kept. */
export function normaliseText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * As above, and also plural and spacing insensitive, for spotting one concept
 * written many ways. Spacing is dropped rather than normalised so "Full-Time"
 * and "fulltime" come out the same.
 */
export function normaliseVocab(value: string): string {
  return normaliseText(value)
    .split(" ")
    .map(word => (word.length >= 4 ? word.replace(/s$/, "") : word))
    .join("");
}

export function detectMojibake(value: string): string | null {
  for (const { pattern, label } of MOJIBAKE)
    if (pattern.test(value)) return label;
  return null;
}

/** Path ancestors of a URL, so a listing page captured as a record can be spotted. */
export function urlAncestors(url: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [];
  }
  const segments = parsed.pathname
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean);
  const out: string[] = [];
  for (let i = segments.length - 1; i >= 0; i--) {
    out.push(
      `${parsed.origin}/${segments.slice(0, i).join("/")}`.replace(/\/+$/, "")
    );
  }
  return out;
}

export const median = (numbers: number[]): number => {
  if (numbers.length === 0) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
};

export const trim = (s: string, n = 80): string =>
  s.length <= n ? s : `${s.slice(0, n)}… (${s.length} chars)`;

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

/** Verb agreement for a sentence built around a count, so "1 column looks" reads right. */
export const agree = (
  n: number,
  singular: string,
  pluralForm: string
): string => (n === 1 ? singular : pluralForm);

export interface Indexed {
  /** Column index per key column that exists in the file. */
  keyIndexes: number[];
  urlIndexes: number[];
  label(row: number): string;
}

/**
 * Resolves which columns identify a record and which hold links, and how to refer
 * to a row in a finding. Row numbers are the spreadsheet's own, header included, so
 * whoever reads the note can jump straight to it.
 */
export function indexTable(table: Table, options: ScanOptions): Indexed {
  const resolve = (names: string[]) =>
    names.map(n => columnIndex(table.columns, n)).filter(i => i >= 0);

  const keyIndexes =
    options.keys.length > 0
      ? resolve(options.keys)
      : table.columns.length > 0
      ? [0]
      : [];
  const urlIndexes =
    options.urlColumns && options.urlColumns.length > 0
      ? resolve(options.urlColumns)
      : table.columns
          .map((c, i) => (isLinkColumnName(c) ? i : -1))
          .filter(i => i >= 0);

  return {
    keyIndexes,
    urlIndexes,
    label(row: number): string {
      const parts = keyIndexes
        .map(i => table.rows[row]?.[i] ?? "")
        .filter(v => v !== "");
      return parts.length > 0
        ? `row ${row + 2}: ${trim(parts.join(" / "), 60)}`
        : `row ${row + 2}`;
    }
  };
}

/** Per-column shape: how full, how varied, how long, and what looks inconsistent. */
export function profileColumns(table: Table, index: Indexed): ColumnProfile[] {
  return table.columns.map((column, c) => {
    const values = table.rows.map(r => r[c] ?? "");
    const nonEmpty = values.filter(v => v.trim() !== "");
    const lengths = nonEmpty.map(v => v.length);
    const numeric = nonEmpty.filter(isNumericish).length;
    const numericShare = nonEmpty.length === 0 ? 0 : numeric / nonEmpty.length;

    const flags: string[] = [];
    if (numericShare > 0.1 && numericShare < 0.9)
      flags.push("mixed number and text");
    const withCurrency = nonEmpty.filter(v => CURRENCY.test(v)).length;
    if (withCurrency > 0 && withCurrency < nonEmpty.length) {
      flags.push(`currency symbol on ${withCurrency} of ${nonEmpty.length}`);
    }
    const commaDecimal = nonEmpty.filter(v => /\d,\d{1,2}\b/.test(v)).length;
    const dotDecimal = nonEmpty.filter(v => /\d\.\d{1,2}\b/.test(v)).length;
    if (commaDecimal > 0 && dotDecimal > 0) {
      flags.push("both comma and point used as the decimal mark");
    }
    if (index.urlIndexes.includes(c)) flags.push("read as a link column");

    return {
      column,
      filled: nonEmpty.length,
      fillRate:
        table.rows.length === 0 ? 0 : nonEmpty.length / table.rows.length,
      distinct: new Set(nonEmpty).size,
      medianLength: median(lengths),
      // Reduce rather than spread, for the same reason as the width in table.ts.
      maxLength: lengths.reduce((longest, n) => Math.max(longest, n), 0),
      numericShare,
      flags
    };
  });
}

/** What Excel does to a cell on open, for check 11. */
export type ExcelConversion =
  | "date"
  | "time"
  | "pair"
  | "leading zero"
  | "long number"
  | "scientific"
  | "formula";

// Month names Excel reads in a Portuguese or English locale: full names, or three-letter abbreviations.
const MONTH =
  "(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|" +
  "january|february|march|april|may|june|july|august|september|october|november|december|" +
  "(?:jan|fev|feb|mar|abr|apr|mai|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dec)\\.?)";
const TIME = "\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s?[ap]\\.?m\\.?)?";
const EXCEL_RULES: [ExcelConversion, RegExp][] = [
  // 07-09-2026, 7/9/26, 2026-09-07, each optionally with a time: a date serial, shown as ##### or with 00:00.
  [
    "date",
    new RegExp(
      `^(?:\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|\\d{4}[-/]\\d{1,2}[-/]\\d{1,2})(?:[ T]${TIME})?$`,
      "i"
    )
  ],
  // 7 Set 2026, 7-Sep, Sep-26, Setembro 2026.
  [
    "date",
    new RegExp(
      `^(?:\\d{1,2}[-/ ]${MONTH}(?:[-/ ]\\d{2,4})?|${MONTH}[-/ ]\\d{1,4})$`,
      "i"
    )
  ],
  ["time", new RegExp(`^${TIME}$`, "i")],
  // 5-15, 12-25, 1/2, 30/06: a day-month or month-year pair, so a quantity range, a fraction or a short date opens as a date.
  ["pair", /^\d{1,2}[-/]\d{1,4}$/],
  // A code of 4+ digits; a short "08" loses a zero that carries no meaning.
  ["leading zero", /^0\d{3,}$/],
  ["long number", /^\d{12,}$/],
  ["scientific", /^\d+(?:[.,]\d+)?e[+-]?\d+$/i],
  // =, + and @ start a formula; so does - before a letter. A lone "-" stays text.
  ["formula", /^(?:[=+@]|-(?=[^\d.,\s]))/]
];

/**
 * How Excel would convert this cell on open, or null when it stays as written.
 * Whole-cell only: Excel leaves a date inside prose alone. Links never convert.
 */
export function excelConversion(value: string): ExcelConversion | null {
  const v = value.trim();
  if (v === "" || /^(?:https?:\/\/|www\.)/i.test(v)) return null;
  for (const [kind, re] of EXCEL_RULES) if (re.test(v)) return kind;
  return null;
}
