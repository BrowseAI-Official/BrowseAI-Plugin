# qa-scan

The mechanical pass of the data QA checklist. It settles every check in
[`../checks.md`](../checks.md) marked `qa-scan`, across the whole file rather than a sample, and
names the checks it cannot settle so a partial pass never reads as a complete one.

TypeScript, run directly by Node 22.18 or later. No build step, no dependencies, no credentials.
It reads local files and never writes to them. The only network use is the optional
`--check-urls`, which requests the source URLs found in the file.

Run it from the skill directory (the folder that holds `SKILL.md`):

```bash
node scripts/qa-scan.ts <file>... [options]
```

Reads **CSV, TSV, JSON, JSONL and XLSX**. Cells are compared as text, so a price written as
`1.234,00` stays as written and the decimal-separator check has something to find.

If `node --version` is older than 22.18, the scripts will not run as they are. Tell the user,
and run the mechanical checks by hand from [`../checks.md`](../checks.md) instead.

## Options

| Flag | What it does |
|---|---|
| `--schema <path>` | The expected schema. A `.txt` of one field per line, a `.json` array or `{ "columns": [...] }`, or a `.csv` whose header row is the schema. **Without it check 4 comes back `can't tell` rather than passing**, and check 5 falls back to column-name patterns. Never build this file from the header of the file being checked. |
| `--key <column>` | Natural key, repeatable. Defaults to the first column, which is often wrong, so pass it. |
| `--url-column <column>` | A column defined to hold a link, repeatable. Detected by name when omitted. |
| `--expect-rows <n>` | The record count from the source's own index (check 12). |
| `--category <column>` | The controlled column carrying the category (check 13). |
| `--expect <a=41,b=12>` | Expected record count per category (check 13). |
| `--not-published <a,b>` | Fields already recorded as not published by this source, per check 14. An empty column named here is expected rather than an empty-column blocker. Only pass a field that was established by opening pages, never one inferred from the file. |
| `--field-rules <path>` | This dataset's own column rules for checks 11, 21, 22 and 30. See [Field rules](#field-rules). |
| `--compare-to <path>` | The earlier file this one replaces (check 31). |
| `--check-urls` | Resolve every distinct source URL over the network (check 32). |
| `--url-limit <n>` | Cap on URLs resolved. Default 300. A run that hits the cap reports check 32 as `can't tell` rather than passing it, since the rest of the file is unchecked. |
| `--sheet <name>` | Worksheet to read from an XLSX. Default the first. |
| `--max-examples <n>` | Examples printed per finding. Default 3. |
| `--json` | Findings as JSON rather than a report. |
| `--help` | Print the options. |

## Exit codes

| Code | Meaning |
|---|---|
| `4` | Nothing failed, but checks are still unsettled and have to be run against the source by hand. **The best a mechanical pass alone can return, and not a pass**, since checks 1, 2, 9, 14 to 18, 21, 22, 26, 28, 29 and 31 need the source, the request or the user's own rules |
| `1` | At least one non-blocker failure |
| `2` | At least one blocker |
| `3` | The input could not be read, which is check 1 failing |
| `0` | Nothing failed and nothing was left unsettled. Reserved, and unreachable from a scan alone |

Stop on `2` and read the report. Never treat "not 1 and not 2" as a pass. A clean mechanical
pass means the cheap checks found nothing, not that the data is right.

## Field rules

The scanner holds no vocabulary of its own. Which values belong in which column is a fact about
one dataset, so it is supplied as a JSON file and kept next to that dataset's schema:

```json
{
  "nameColumn": "Product Name",
  "categoryColumn": "Category",
  "misplacedValues": [
    { "columns": ["Duration"], "pattern": "^(online|on site|hybrid)$", "describedAs": "a format, not a duration" },
    { "columns": ["Brand"], "pattern": "\\.(png|jpe?g|svg)$", "describedAs": "an image file name" }
  ],
  "nameNoise": [
    { "pattern": "\\b20\\d\\d\\b", "describedAs": "a year" }
  ],
  "openedInExcel": true,
  "excelSkipColumns": ["Release Date"],
  "distinctColumnPairs": [
    { "columns": ["Member Price", "Non-member Price"], "describedAs": "copied between audiences" }
  ]
}
```

| Key | Check | Meaning |
|---|---|---|
| `misplacedValues` | 21 | A filled cell in one of `columns` matching `pattern` holds content that belongs in another field |
| `nameColumn`, `categoryColumn` | 22 | Fails a row whose name starts with that row's own category value. `categoryColumn` falls back to `--category` |
| `nameNoise` | 22 | Words a name must not carry. Matched against `nameColumn` only |
| `openedInExcel` | 11 | Turns the Excel check on. `excelSkipColumns` exempts columns the reader wants Excel to convert |
| `distinctColumnPairs` | 30 | Two columns that must not mirror each other |

Patterns are JavaScript regular expressions, case-insensitive unless the rule sets `"flags"`.
For names outside plain ASCII, `\b` treats an accented letter as a word edge, so use
`(?<!\p{L})word(?!\p{L})` with `"flags": "iu"` instead.

Write a rule only for a shape that was confirmed on a page. With no rules file, checks 21 and 22
are `can't tell` and check 11 is listed as not run.

## Worked examples

A first scan with the schema, the key and the count from the source's listing:

```bash
node scripts/qa-scan.ts ./exports/products.csv \
  --schema ./exports/schema.txt \
  --key "Product Name" \
  --category "Category" \
  --expect-rows 41 \
  --check-urls
```

A re-export after a fix, compared against the file it replaces:

```bash
node scripts/qa-scan.ts ./exports/products-new.csv \
  --schema ./exports/schema.txt --key "Product Name" \
  --compare-to ./exports/products.csv
```

Where the same data exists as CSV and JSON, scan both and diff the reports. They should be
identical apart from the file name, and a difference is a finding about one of the two files:

```bash
diff <(node scripts/qa-scan.ts products.csv  --schema schema.txt | tail -n +3) \
     <(node scripts/qa-scan.ts products.json --schema schema.txt | tail -n +3)
```

The report has these parts: blockers, failures, what could not be settled, clean checks, the
column profile, the checks to run against the source, and a suggested sample of records to open.
The sample is picked from the file rather than uniformly: the longest values, the records where
a sparse column is blank, and the rarest value of each controlled field. Those are where defects
survive.

## Layout

| File | What it holds |
|---|---|
| `qa-scan.ts` | The CLI: flags, the network half of check 32, and the report |
| `checks.ts` | One function per check, keeping the numbering in `../checks.md`, plus the list of checks a script cannot settle |
| `detect.ts` | The primitives: what counts as a number, as the same value written twice, as a pipeline column, plus the per-column profile |
| `table.ts` | Readers for CSV, TSV, JSON, JSONL and XLSX |
| `*.test.ts` | Tests for the three modules above |

## Tests

```bash
node --test scripts/*.test.ts
```

The XLSX reader test builds a real workbook with the `zip` command and skips itself where `zip`
is not installed, so the reader is checked against an archive it did not write itself.
