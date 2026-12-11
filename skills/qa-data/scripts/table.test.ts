/**
 * Assertions on reading a data file.
 *
 * The risk being guarded against is a parser that quietly loses records, since
 * every count in the QA report is computed from what came out of here. A row lost in
 * parsing reads as a coverage gap in the source, which sends whoever fixes it to
 * look in the wrong place.
 *
 * Run from the skill directory: node --test scripts/*.test.ts
 */

import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  readFileSync,
  rmSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  columnIndex,
  decodeXml,
  parseDelimited,
  readTable,
  sniffDelimiter,
  unzip
} from "./table.ts";

const buf = (s: string) => Buffer.from(s, "utf8");

test("quoted fields keep their delimiters, newlines and doubled quotes", () => {
  const rows = parseDelimited(
    'a,b\n"x,1","line\nbreak"\n"say ""hi""",2\n',
    ","
  );
  assert.deepEqual(rows, [
    ["a", "b"],
    ["x,1", "line\nbreak"],
    ['say "hi"', "2"]
  ]);
});

test("a trailing newline does not create a phantom record", () => {
  const table = readTable("d.csv", buf("a,b\n1,2\n"));
  assert.equal(table.rows.length, 1);
});

test("CRLF and a lone CR both end a row", () => {
  assert.deepEqual(parseDelimited("a,b\r\n1,2\r3,4", ","), [
    ["a", "b"],
    ["1", "2"],
    ["3", "4"]
  ]);
});

test("the delimiter is sniffed from the header, semicolons included", () => {
  assert.equal(sniffDelimiter("name;price;url\nA;1;u"), ";");
  assert.equal(sniffDelimiter("name,price\nA,1"), ",");
  assert.equal(sniffDelimiter("name\tprice\nA\t1"), "\t");
});

test("short rows are padded to the header width and reported", () => {
  const table = readTable("d.csv", buf("a,b,c\n1,2\n"));
  assert.deepEqual(table.rows, [["1", "2", ""]]);
  assert.ok(table.notes.some(n => n.includes("different field count")));
});

test("a row wider than the header widens the table rather than losing cells", () => {
  const table = readTable("d.csv", buf("a,b\n1,2,3\n"));
  assert.equal(table.columns.length, 3);
  assert.deepEqual(table.rows, [["1", "2", "3"]]);
});

test("a byte-order mark is stripped and noted, not left on the first header", () => {
  const table = readTable("d.csv", buf("\ufeffname,price\nA,1\n"));
  assert.deepEqual(table.columns, ["name", "price"]);
  assert.ok(table.notes.some(n => n.includes("byte-order mark")));
});

test("a title above the header row is called out rather than read as the header", () => {
  const table = readTable(
    "titled.csv",
    buf("Catalogue export 2,,\nName,Price,URL\nA,1,u\n")
  );
  assert.ok(
    table.notes.some(n =>
      n.includes("may be a title rather than the header row")
    )
  );

  const normal = readTable("d.csv", buf("Name,Price,URL\nA,1,u\n"));
  assert.equal(normal.notes.length, 0);
});

test("blank lines are ignored and counted", () => {
  const table = readTable("d.csv", buf("a,b\n1,2\n\n\n3,4\n"));
  assert.equal(table.rows.length, 2);
  assert.ok(table.notes.some(n => n.includes("blank line")));
});

test("JSON records give a column union in first-seen order", () => {
  const table = readTable(
    "d.json",
    buf('[{"name":"A","price":"1"},{"name":"B","url":"u"}]')
  );
  assert.deepEqual(table.columns, ["name", "price", "url"]);
  assert.deepEqual(table.rows, [
    ["A", "1", ""],
    ["B", "", "u"]
  ]);
});

test("a wrapped export is unwrapped, and nested values are kept as text", () => {
  const table = readTable(
    "d.json",
    buf('{"data":[{"a":1,"b":{"c":2},"d":[1,2]}]}')
  );
  assert.deepEqual(table.columns, ["a", "b", "d"]);
  assert.deepEqual(table.rows, [["1", '{"c":2}', "[1,2]"]]);
});

test("a captured list under its own name is found without a known wrapper key", () => {
  const table = readTable("d.json", buf('{"Products":[{"a":"1"}]}'));
  assert.deepEqual(table.rows, [["1"]]);
});

test("JSONL reads one record per line", () => {
  const table = readTable("d.jsonl", buf('{"a":"1"}\n{"a":"2"}\n'));
  assert.deepEqual(table.rows, [["1"], ["2"]]);
});

test("XML entities and numeric references decode", () => {
  assert.equal(
    decodeXml("Fees &amp; charges &lt;1&gt; &#8364;5 &#x20AC;6"),
    "Fees & charges <1> €5 €6"
  );
});

test("A1 references map to zero-based columns past Z", () => {
  assert.equal(columnIndex("A1"), 0);
  assert.equal(columnIndex("Z9"), 25);
  assert.equal(columnIndex("AA1"), 26);
  assert.equal(columnIndex("AB12"), 27);
});

/** Builds a real xlsx with the `zip` CLI, so the reader is not tested against its own writer. */
function buildXlsx(dir: string): string | null {
  const parts: Record<string, string> = {
    "[Content_Types].xml":
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="xml" ContentType="application/xml"/></Types>',
    "xl/workbook.xml":
      '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Export" sheetId="1" r:id="rId1"/><sheet name="Notes" sheetId="2" r:id="rId2"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    "xl/sharedStrings.xml":
      '<?xml version="1.0"?><sst count="4" uniqueCount="4">' +
      "<si><t>Product</t></si><si><t>Price</t></si>" +
      "<si><r><t>Garden </t></r><r><t>Chair</t></r></si>" +
      "<si><t>Fees &amp; charges</t></si></sst>",
    "xl/worksheets/sheet1.xml":
      '<?xml version="1.0"?><worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Note</t></is></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1234.5</v></c><c r="C2" t="s"><v>3</v></c></row>' +
      // A row with a gap: no B cell at all, so the C value must not slide left.
      '<row r="3"><c r="A3" t="inlineStr"><is><t>Bachelor of Nursing</t></is></c><c r="C3" t="s"><v>3</v></c></row>' +
      "</sheetData></worksheet>",
    "xl/worksheets/sheet2.xml":
      '<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>other</t></is></c></row></sheetData></worksheet>'
  };

  for (const [name, body] of Object.entries(parts)) {
    const path = join(dir, name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, body, "utf8");
  }
  try {
    execFileSync("zip", ["-q", "-r", "book.xlsx", ...Object.keys(parts)], {
      cwd: dir
    });
  } catch {
    return null;
  }
  return join(dir, "book.xlsx");
}

test("XLSX: shared strings, rich text, inline strings and gaps in a row", t => {
  const dir = mkdtempSync(join(tmpdir(), "qa-scan-xlsx-"));
  try {
    const path = buildXlsx(dir);
    if (path === null) return t.skip("the zip CLI is not installed");

    const zip = unzip(readFileSync(path));
    assert.ok(zip.has("xl/workbook.xml"));

    const table = readTable(path, readFileSync(path));
    assert.deepEqual(table.columns, ["Product", "Price", "Note"]);
    assert.deepEqual(table.rows, [
      ["Garden Chair", "1234.5", "Fees & charges"],
      ["Bachelor of Nursing", "", "Fees & charges"]
    ]);
    assert.ok(table.notes.some(n => n.includes('read sheet "Export"')));
    assert.ok(table.notes.some(n => n.includes("Notes")));

    const second = readTable(path, readFileSync(path), "Notes");
    assert.deepEqual(second.columns, ["other"]);

    assert.throws(
      () => readTable(path, readFileSync(path), "Nope"),
      /no sheet named/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a file with more rows than Math.max takes arguments still reads", () => {
  // Spreading one argument per row threw RangeError past about 125k rows, and main()
  // reported that as a file that will not open, which is a blocker-grade finding
  // against a file that is fine. Row counts in this range are normal for exports.
  const rows = 200_000;
  const csv = [
    "name,url",
    ...Array.from({ length: rows }, (_, i) => `A${i},https://x.test/${i}`)
  ].join("\n");
  const table = readTable("big.csv", buf(csv));
  assert.equal(table.rows.length, rows);
  assert.deepEqual(table.columns, ["name", "url"]);
});

test("a file that is not a zip fails loudly rather than reading as empty", () => {
  assert.throws(
    () => readTable("d.xlsx", buf("not a workbook")),
    /not a zip archive/
  );
});
