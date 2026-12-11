/**
 * Assertions on the mechanical checks.
 *
 * Two failure modes matter here and they are not symmetric. A missed defect reaches
 * whoever uses the data. A false finding sends someone to look at a file that is
 * fine, and after a few of those the checker gets ignored, so the tests below pin
 * the clean cases as hard as the dirty ones.
 *
 * Run from the skill directory: node --test scripts/*.test.ts
 */

import assert from "node:assert/strict";
import test from "node:test";

import type { Table } from "./table.ts";
import {
  compareToPrevious,
  indexTable,
  judgementFor,
  scan,
  type Finding,
  type ScanOptions
} from "./checks.ts";

function table(
  columns: string[],
  rows: string[][],
  name = "export.csv"
): Table {
  return {
    path: `/tmp/${name}`,
    name,
    format: "csv",
    columns,
    rows,
    notes: []
  };
}

function options(over: Partial<ScanOptions> = {}): ScanOptions {
  return { keys: [], maxExamples: 3, siblings: [], ...over };
}

const find = (findings: Finding[], check: number): Finding => {
  const f = findings.find(x => x.check === check);
  assert.ok(f, `check ${check} was not run`);
  return f;
};

const rows = (n: number, make: (i: number) => string[]): string[][] =>
  Array.from({ length: n }, (_, i) => make(i));

test("check 3: a column blank on every record is a blocker, a sparse one is not", () => {
  const empty = scan(
    table(
      ["Name", "Price"],
      [
        ["A", ""],
        ["B", ""]
      ]
    ),
    options({ keys: ["Name"] })
  );
  const f = find(empty.findings, 3);
  assert.equal(f.status, "fail");
  assert.equal(f.blocker, true);
  assert.match(f.examples[0], /Price: 0 of 2/);

  const sparse = scan(
    table(
      ["Name", "Price"],
      rows(20, i => [`A${i}`, i === 0 ? "10" : ""])
    ),
    options({ keys: ["Name"] })
  );
  const s = find(sparse.findings, 3);
  assert.equal(s.status, "pass");
  assert.match(s.detail, /check 14/);
});

test("check 4: missing, extra, duplicated and reordered fields, and no schema is not a pass", () => {
  const schema = ["Name", "Price", "Duration"];
  const clean = scan(
    table(schema, [["A", "1", "3"]]),
    options({ schema, keys: ["Name"] })
  );
  assert.equal(find(clean.findings, 4).status, "pass");

  const dirty = scan(
    table(["Name", "Precio", "Duration", "Duration"], [["A", "1", "3", "3"]]),
    options({ schema, keys: ["Name"] })
  );
  const f = find(dirty.findings, 4);
  assert.equal(f.status, "fail");
  assert.ok(f.examples.some(e => e.includes("missing: Price")));
  assert.ok(
    f.examples.some(e => e.includes("not in the expected schema: Precio"))
  );
  assert.ok(f.examples.some(e => e.includes("Duration appears 2 times")));

  const reordered = scan(
    table(["Price", "Name", "Duration"], [["1", "A", "3"]]),
    options({ schema, keys: ["Name"] })
  );
  assert.ok(
    find(reordered.findings, 4).examples.some(e =>
      e.includes("different order")
    )
  );

  const noSchema = scan(
    table(schema, [["A", "1", "3"]]),
    options({ keys: ["Name"] })
  );
  assert.equal(find(noSchema.findings, 4).status, "cant_tell");
});

test("check 5: with a schema it classifies rather than failing, since check 4 has the verdict", () => {
  // Firing a second blocker here would call an origin-URL column a leftover when the
  // schema may simply not have listed it.
  const t = table(["_row", "Name", "sourceUrl"], [["1", "A", "u"]]);
  const flagged = scan(t, options({ schema: ["Name"], keys: ["Name"] }));
  const five = find(flagged.findings, 5);
  assert.equal(five.status, "pass");
  assert.match(five.detail, /Check 4 carries the verdict/);
  assert.ok(five.examples.includes("_row"));
  assert.ok(five.examples.includes("sourceUrl"));
  // And check 4 does carry it.
  const four = find(flagged.findings, 4);
  assert.equal(four.status, "fail");
  assert.ok(
    four.examples.some(
      e => e.includes("not in the expected schema") && e.includes("_row")
    )
  );

  const expected = scan(
    t,
    options({ schema: ["_row", "Name", "sourceUrl"], keys: ["Name"] })
  );
  assert.equal(find(expected.findings, 5).status, "pass");

  const unknown = scan(t, options({ keys: ["Name"] }));
  assert.equal(find(unknown.findings, 5).status, "cant_tell");
});

test("check 4: a different column order is a note, never the reason the check fails", () => {
  const schema = ["Name", "Price", "Duration"];
  const reordered = scan(
    table(["Price", "Name", "Duration"], [["1", "A", "3"]]),
    options({ schema, keys: ["Name"] })
  );
  const f = find(reordered.findings, 4);
  assert.equal(f.status, "pass");
  assert.ok(
    f.examples.some(
      e => e.startsWith("note, not a defect") && e.includes("different order")
    )
  );
});

test("check 3: a field recorded as not published is expected rather than a blocker", () => {
  const t = table(
    ["Name", "rankings", "credits"],
    [
      ["A", "", ""],
      ["B", "", ""]
    ]
  );
  const blind = find(scan(t, options({ keys: ["Name"] })).findings, 3);
  assert.equal(blind.status, "fail");

  const recorded = find(
    scan(t, options({ keys: ["Name"], notPublished: ["rankings"] })).findings,
    3
  );
  assert.equal(recorded.status, "fail");
  assert.ok(recorded.examples.some(e => e.startsWith("credits: 0 of 2")));
  assert.ok(
    recorded.examples.some(
      e => e.includes("recorded as not published") && e.includes("rankings")
    )
  );

  const allKnown = find(
    scan(t, options({ keys: ["Name"], notPublished: ["rankings", "credits"] }))
      .findings,
    3
  );
  assert.equal(allKnown.status, "pass");
});

test("check 3: a known-unpublished field and a sparse column are both reported, not one or the other", () => {
  const t = table(
    ["Name", "rankings", "total price"],
    rows(20, i => [`A${i}`, "", i === 0 ? "1200" : ""])
  );
  const f = find(
    scan(t, options({ keys: ["Name"], notPublished: ["rankings"] })).findings,
    3
  );
  assert.equal(f.status, "pass");
  assert.match(f.detail, /except the 1 already recorded as not published/);
  assert.match(f.detail, /1 column under 15% filled/);
  assert.ok(
    f.examples.some(
      e => e.includes("recorded as not published") && e.includes("rankings")
    )
  );
  assert.ok(f.examples.some(e => e.startsWith("total price: 1 of 20")));
});

test("check 6: blank keys, header rows as data, parameterised URLs and parent pages", () => {
  const t = table(
    ["Name", "URL"],
    [
      ["A", "https://x.test/law/contract"],
      ["", "https://x.test/law/tort"],
      ["Name", "URL"],
      ["D", "https://x.test/search?q=law"],
      ["E", "https://x.test/law"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 6);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /blank identifying field/);
  assert.match(f.detail, /repeating the header row/);
  assert.match(f.detail, /filter parameter or a page fragment/);
  // The listing page is the finding, not the two records underneath it.
  assert.match(f.detail, /1 row whose URL is the parent of other rows/);
  assert.ok(f.examples.some(e => e.startsWith("listing page: row 6")));
});

test("check 6: a query string on the whole file is how the source addresses pages, not navigation", () => {
  // Flagging any query string fails this check on 100% of the rows of files that
  // are fine, for example a source whose detail pages are `?cp=023`.
  const t = table(
    ["Name", "URL"],
    rows(40, i => [`A${i}`, `https://shop.example.test/catalog?id=${i}`])
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 6);
  assert.equal(f.status, "pass");
  assert.ok(
    f.examples.some(e => e.includes("how this source addresses pages"))
  );
});

test("check 6: extra link columns do not turn a whole-column query pattern into a minority", () => {
  // The ratio counts rows, not URL cells. Counting cells let three link columns push
  // a pattern on every row down to a third and fail it.
  const t = table(
    ["Name", "Source URL", "Brochure link", "JSON link"],
    rows(30, i => [
      `A${i}`,
      `https://shop.example.test/catalog?id=${i}`,
      `https://shop.example.test/pdf/${i}`,
      `https://shop.example.test/json/${i}`
    ])
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 6);
  assert.equal(f.status, "pass");
  assert.ok(
    f.examples.some(e =>
      e.includes("30 rows of the 30 carrying a URL have a query string")
    )
  );
});

test("check 6: a filtered listing URL is still flagged, and so is a minority query string", () => {
  const filtered = table(
    ["Name", "URL"],
    [
      ["A", "https://shop.example.test/product/law"],
      ["B", "https://shop.example.test/search?search=law&page=2"],
      ["C", "https://shop.example.test/product/management#requirements"]
    ]
  );
  const f = find(scan(filtered, options({ keys: ["Name"] })).findings, 6);
  assert.equal(f.status, "fail");
  assert.match(
    f.detail,
    /2 rows whose URL carries a filter parameter or a page fragment/
  );

  const minority = table(
    ["Name", "URL"],
    rows(20, i => [
      `A${i}`,
      i === 0
        ? "https://shop.example.test/catalog?id=1"
        : `https://shop.example.test/product/${i}`
    ])
  );
  const m = find(scan(minority, options({ keys: ["Name"] })).findings, 6);
  assert.equal(m.status, "fail");
  assert.match(
    m.detail,
    /1 row whose URL carries a query string where the rest of the file has none/
  );
});

test("check 6: a clean file passes, including URLs that merely share a prefix string", () => {
  const t = table(
    ["Name", "URL"],
    [
      ["A", "https://x.test/law/contract"],
      ["B", "https://x.test/law/contract-advanced"]
    ]
  );
  assert.equal(
    find(scan(t, options({ keys: ["Name"] })).findings, 6).status,
    "pass"
  );
});

test("check 7: each link column is grouped on its own, not as one composite value", () => {
  // Same source URL, different brochure link. Grouping the two columns together
  // would treat these as distinct rows and miss the duplicate.
  const t = table(
    ["Name", "Source URL", "Brochure link"],
    [
      ["A", "https://x.test/1", "https://x.test/a.pdf"],
      ["B", "https://x.test/1", "https://x.test/b.pdf"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 7);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /1 URL \(Source URL\) appears more than once/);
  assert.ok(
    f.examples.some(e => e.startsWith("same Source URL: row 2: A | row 3: B"))
  );
});

test("check 7: the same URL twice is ours, the same name twice may be theirs", () => {
  const t = table(
    ["Name", "URL"],
    [
      ["A", "https://x.test/1"],
      ["A", "https://x.test/2"],
      ["B", "https://x.test/3"],
      ["C", "https://x.test/3"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 7);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /1 URL appears more than once, so the same page was captured twice/);
  assert.match(f.detail, /1 key appears more than once/);
});

test("check 8: mojibake is found in cells and in headers", () => {
  const f = find(
    scan(table(["Name"], [["NursÃ­ng"]]), options({ keys: ["Name"] })).findings,
    8
  );
  assert.equal(f.status, "fail");
  assert.match(f.detail, /1 cell/);
});

test("check 10: version markers across sibling files fail, one file alone cannot be settled", () => {
  const t = table(["Name"], [["A"]], "law.csv");
  assert.equal(
    find(scan(t, options({ keys: ["Name"] })).findings, 10).status,
    "cant_tell"
  );

  const siblings = scan(
    t,
    options({ keys: ["Name"], siblings: ["law_v2.csv"] })
  );
  const f = find(siblings.findings, 10);
  assert.equal(f.status, "fail");
  assert.ok(f.examples.includes("law_v2.csv"));
});

test("check 12: the ratio is reported the way a reader would report it back", () => {
  const t = table(
    ["Name"],
    rows(12, i => [`A${i}`])
  );
  const f = find(
    scan(t, options({ keys: ["Name"], expectRows: 41 })).findings,
    12
  );
  assert.equal(f.status, "fail");
  assert.match(f.detail, /12 of 41 records present \(29% of the source\)/);
  assert.match(f.detail, /pagination/);

  const exact = scan(t, options({ keys: ["Name"], expectRows: 12 }));
  assert.equal(find(exact.findings, 12).status, "pass");
  assert.equal(
    find(scan(t, options({ keys: ["Name"] })).findings, 12).status,
    "cant_tell"
  );
});

test("check 13: an absent category is named, and no expectation is not a pass", () => {
  const t = table(
    ["Name", "Type"],
    [
      ["A", "Bachelor"],
      ["B", "Bachelor"],
      ["C", "Master"]
    ]
  );
  const expectByCategory = new Map([
    ["Bachelor", 2],
    ["Master", 4],
    ["Doctorate", 3]
  ]);
  const f = find(
    scan(
      t,
      options({ keys: ["Name"], categoryColumn: "Type", expectByCategory })
    ).findings,
    13
  );
  assert.equal(f.status, "fail");
  assert.ok(
    f.examples.some(e => e.includes("Doctorate: absent, source lists 3"))
  );
  assert.ok(f.examples.some(e => e.includes("Master: 1 of 4")));

  const noExpect = scan(t, options({ keys: ["Name"], categoryColumn: "Type" }));
  assert.equal(find(noExpect.findings, 13).status, "cant_tell");
});

test("check 19: a bare URL in a content field fails, and link columns are left alone", () => {
  const t = table(
    ["Name", "Price", "URL"],
    [
      ["A", "https://x.test/fees", "https://x.test/1"],
      ["B", "1200", "https://x.test/2"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 19);
  assert.equal(f.status, "fail");
  assert.match(f.examples[0], /^Price: 1 of 2/);
});

test("check 20: the value repeating its own caption", () => {
  const t = table(
    ["Duration", "Name"],
    [
      ["Duration 4 years", "A"],
      ["Duration: 3 years", "B"],
      ["2 years", "C"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 20);
  assert.equal(f.status, "fail");
  assert.match(f.examples[0], /Duration: 2 of 3/);
});

test("check 23: case, accent and plural variants of one value are one finding", () => {
  const t = table(
    ["Name", "Modality"],
    rows(12, i => [`A${i}`, ["Onsite", "onsite", "Online", "ONLINE"][i % 4]])
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 23);
  assert.equal(f.status, "fail");
  assert.match(f.examples[0], /Modality: 4 distinct values, 2 of them/);
});

test("check 23: a genuinely normalised controlled field passes", () => {
  const t = table(
    ["Name", "Modality"],
    rows(12, i => [`A${i}`, i % 2 === 0 ? "Onsite" : "Online"])
  );
  assert.equal(
    find(scan(t, options({ keys: ["Name"] })).findings, 23).status,
    "pass"
  );
});

test("check 23: a large taxonomy is still checked, and mixed capitalisation is a finding", () => {
  // 40 distinct values over 60 rows was previously above the ceiling, so the column
  // was excluded from the check that its own contents fail.
  const vocab = Array.from({ length: 36 }, (_, i) => `Area ${i}`);
  const t = table(
    ["Name", "area"],
    rows(60, i => [
      `A${i}`,
      i < 3
        ? "LAW"
        : i < 6
        ? "Law"
        : i < 9
        ? "BUSINESS"
        : vocab[i % vocab.length]
    ])
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 23);
  assert.equal(f.status, "fail");
  assert.ok(f.examples.some(e => e.includes('"LAW" = "Law"')));
  assert.ok(f.examples.some(e => e.includes("two conventions in one column")));
});

test("check 20: the source's own caption in front of the value is caught", () => {
  const t = table(
    ["Name", "total price"],
    [
      ["A", "Price (members): 3.500€"],
      ["B", "Price (members): 2.900€"],
      ["C", "Booking fee (non-refundable): 51€"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 20);
  assert.equal(f.status, "fail");
  assert.match(
    f.examples[0],
    /total price: 3 of 3 values carry the source's own caption/
  );

  // "Duration: 3 years" matches both shapes. One defective column, not two.
  const both = table(
    ["Name", "Duration"],
    [
      ["A", "Duration: 3 years"],
      ["B", "Duration: 4 years"],
      ["C", "Duration: 5 years"]
    ]
  );
  const b = find(scan(both, options({ keys: ["Name"] })).findings, 20);
  assert.match(b.detail, /^1 field carries a caption/);
  assert.equal(b.examples.length, 2);

  // A clean price column, a prose column with one "Note:" line, and titles
  // that legitimately carry a colon, all stay clean.
  const clean = table(
    ["Name", "total price", "notes", "title"],
    [
      [
        "A",
        "3.500€",
        `Note: ${"x".repeat(250)}`,
        "History: Early Modern Europe"
      ],
      ["B", "2.900€", "plain prose", "History: The Industrial Revolution"],
      ["C", "51€", "more prose", "Security Studies: Crisis Response"]
    ]
  );
  assert.equal(
    find(scan(clean, options({ keys: ["Name"] })).findings, 20).status,
    "pass"
  );
});

test("check 21: the column rules come from the rules file, not from this script", () => {
  const rules = {
    misplacedValues: [
      {
        columns: ["Duration"],
        pattern: /^(online|on site|hybrid)$/i,
        describedAs: "a format, not a duration"
      },
      {
        columns: ["Partners"],
        pattern: /^\S+\.(png|jpe?g)$/i,
        describedAs: "an image file"
      }
    ]
  };

  const dirty = scan(
    table(
      ["Name", "Duration", "Partners"],
      [
        ["A", "Hybrid", "logo.png"],
        ["B", "2 years", "Chamber of Commerce"]
      ]
    ),
    options({ keys: ["Name"], fieldRules: rules })
  );
  const f = find(dirty.findings, 21);
  assert.equal(f.status, "fail");
  assert.ok(f.examples.some(e => e.startsWith("Duration:")));
  assert.ok(f.examples.some(e => e.startsWith("Partners:")));
  assert.ok(f.examples.some(e => e.includes("a format, not a duration")));

  const clean = scan(
    table(
      ["Name", "Duration", "Partners"],
      [["A", "2 years", "Chamber of Commerce"]]
    ),
    options({ keys: ["Name"], fieldRules: rules })
  );
  assert.equal(find(clean.findings, 21).status, "pass");

  // No rules is the default, and the default knows nothing about any one dataset.
  const unconfigured = scan(
    table(["Name", "Duration", "Partners"], [["A", "Hybrid", "logo.png"]]),
    options({ keys: ["Name"] })
  );
  const none = find(unconfigured.findings, 21);
  assert.equal(none.status, "cant_tell");
  assert.match(none.detail, /--field-rules/);

  // Rules given, but for columns this file does not have.
  const elsewhere = scan(
    table(["Name", "Price"], [["A", "1"]]),
    options({ keys: ["Name"], fieldRules: rules })
  );
  assert.equal(find(elsewhere.findings, 21).status, "cant_tell");
});

test("check 22: a name that repeats its own category, with no vocabulary of its own", () => {
  const rules = { nameColumn: "Model", categoryColumn: "Body" };

  const dirty = scan(
    table(
      ["Body", "Model"],
      [
        ["Sedan", "Sedan Model X"],
        ["Hatchback", "HATCHBACK ONE"],
        ["Coupe", "Model Z"]
      ]
    ),
    options({ keys: ["Model"], fieldRules: rules })
  );
  const f = find(dirty.findings, 22);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /2 names/);
  assert.ok(f.examples.some(e => e.includes("Sedan Model X")));
  assert.ok(f.examples.some(e => e.includes("HATCHBACK ONE")));

  const clean = scan(
    table(
      ["Body", "Model"],
      [
        ["Sedan", "Model X"],
        ["Coupe", "Model Z"]
      ]
    ),
    options({ keys: ["Model"], fieldRules: rules })
  );
  assert.equal(find(clean.findings, 22).status, "pass");

  // The category column falls back to --category, so a run that already passes
  // one does not have to repeat it in the rules file.
  const viaCategoryFlag = scan(
    table(["Body", "Model"], [["Sedan", "Sedan Model X"]]),
    options({
      keys: ["Model"],
      categoryColumn: "Body",
      fieldRules: { nameColumn: "Model", misplacedValues: [] }
    })
  );
  assert.equal(find(viaCategoryFlag.findings, 22).status, "fail");

  const unconfigured = scan(
    table(["Body", "Model"], [["Sedan", "Sedan Model X"]]),
    options({ keys: ["Model"] })
  );
  const none = find(unconfigured.findings, 22);
  assert.equal(none.status, "cant_tell");
  assert.match(none.detail, /--field-rules/);
});

test("check 22: names carrying the rules' noise words fail; clean names pass", () => {
  const rules = {
    nameColumn: "product name",
    categoryColumn: "type",
    misplacedValues: [],
    nameNoise: [
      { pattern: /\b20\d\d\/20\d\d\b/, describedAs: "a year" },
      {
        pattern: /\(\s*\d+(st|nd|rd|th)?\s*edition\s*\)/i,
        describedAs: "an edition tag"
      }
    ]
  };
  const dirty = scan(
    table(
      ["type", "product name"],
      [
        ["Guide", "Field Atlas 2026/2027"],
        ["Guide", "Pest Control (4th Edition)"],
        ["Manual", "Horse Care"]
      ]
    ),
    options({ keys: ["product name"], fieldRules: rules })
  );
  const f = find(dirty.findings, 22);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /2 names carry words the field rules strip/);
  assert.ok(f.examples.some(e => e.includes("a year")));

  const clean = scan(
    table(
      ["type", "product name"],
      [
        ["Manual", "Horse Care"],
        ["Guide", "Field Atlas"]
      ]
    ),
    options({ keys: ["product name"], fieldRules: rules })
  );
  assert.equal(find(clean.findings, 22).status, "pass");
});

test("check 11: cells Excel converts on open fail only when the rules say files are opened in Excel", () => {
  const rules = {
    misplacedValues: [],
    openedInExcel: true,
    excelSkipColumns: ["kept"]
  };
  const dirty = scan(
    table(
      ["product", "start date", "pack size", "code", "cta", "kept"],
      [
        [
          "A",
          "07-09-2026",
          "5-15",
          "01234",
          "Learn more | https://x.test/a",
          "07-09-2026"
        ],
        ["B", "2026-09-07 00:00", "30", "123456789012", "=HYPERLINK(1)", ""],
        ["C", "7th of September 2026", "12 to 25", "ABCD", "Apply", ""],
        ["D", "Sep-26", "1/2", "-x", "", ""]
      ]
    ),
    options({ keys: ["product"], fieldRules: rules, maxExamples: 20 })
  );
  const f = find(dirty.findings, 11);
  assert.equal(f.status, "fail");
  assert.equal(f.blocker, true);
  assert.match(f.detail, /9 cells/);
  for (const v of [
    "07-09-2026",
    "2026-09-07 00:00",
    "Sep-26",
    "5-15",
    "1/2",
    "01234",
    "123456789012",
    "=HYPERLINK(1)",
    "-x"
  ]) {
    assert.ok(
      f.examples.some(e => e.includes(`"${v}"`)),
      v
    );
  }
  assert.ok(!f.examples.some(e => e.includes("kept")), "skipped column");

  const clean = scan(
    table(
      ["product", "start date", "pack size", "notes"],
      [
        ["C", "7th of September 2026", "5 to 15", "Over 10 options"],
        ["D", "September of 2027", "08", "- Junior, 2 years"],
        ["E", "", "30", "-"]
      ]
    ),
    options({ keys: ["product"], fieldRules: rules })
  );
  assert.equal(find(clean.findings, 11).status, "pass");

  const off = scan(
    table(["product", "start date"], [["A", "07-09-2026"]]),
    options({ keys: ["product"], fieldRules: { misplacedValues: [] } })
  );
  assert.equal(
    off.findings.find(x => x.check === 11),
    undefined
  );
});

test("check 4, --key and the field-rule lookup agree on which header is which", () => {
  // The defect class this pins: two comparison paths reading the same header
  // differently, so check 4 calls a column missing while 21 and 22 treat it as
  // present. All three go through sameColumnName, and column names are identical
  // across export formats, so a camelCase or snake_case header is a different
  // column to all three of them rather than to only one.
  const wanted = "Product Name";
  const cases: Array<[string, boolean]> = [
    ["Product Name", true],
    ["product name", true],
    ["  product name  ", true],
    ["productName", false],
    ["product_name", false]
  ];

  for (const [header, present] of cases) {
    const t = table([header, "Category"], [["Widget", "Gadget"]]);
    const opts = options({
      keys: [wanted],
      schema: [wanted, "Category"],
      fieldRules: {
        nameColumn: wanted,
        categoryColumn: "Category",
        misplacedValues: [
          {
            columns: [wanted],
            pattern: /^Widget$/i,
            describedAs: "a placeholder"
          }
        ]
      }
    });
    const result = scan(t, opts);

    const schemaSaysPresent = find(result.findings, 4).status === "pass";
    const keySaysPresent = indexTable(t, opts).keyIndexes.length > 0;
    const rulesSayPresent = find(result.findings, 21).status !== "cant_tell";
    const nameSaysPresent = find(result.findings, 22).status !== "cant_tell";

    assert.equal(schemaSaysPresent, present, `check 4 on "${header}"`);
    assert.equal(keySaysPresent, present, `--key on "${header}"`);
    assert.equal(rulesSayPresent, present, `check 21 lookup on "${header}"`);
    assert.equal(nameSaysPresent, present, `check 22 lookup on "${header}"`);
  }
});

test("check 24: values that stop mid-list", () => {
  const t = table(
    ["Name", "Languages"],
    [
      ["A", "Spanish, English,"],
      ["B", "Spanish and"],
      ["C", "Spanish"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 24);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /cut short/);
  assert.equal(f.examples.length, 1);
  assert.match(f.examples[0], /Languages: 2 values end mid-list/);
});

test("check 24: a repeated constant at the column maximum is not a cap", () => {
  // Many rows sharing one 50-character URL would trip this, and the URL is a
  // working link rather than a truncated one.
  const url = "https://secure.example.test/applications/pagealign";
  assert.equal(url.length, 50);
  const t = table(
    ["Name", "cta"],
    rows(20, i => [`A${i}`, i === 0 ? "https://short.test/" : url])
  );
  assert.equal(
    find(scan(t, options({ keys: ["Name"] })).findings, 24).status,
    "pass"
  );
});

test("check 24: a real cap truncates different values to the same length, and does fire", () => {
  const t = table(
    ["Name", "career opportunities"],
    rows(12, i => [`A${i}`, `${String(i).padStart(2, "0")} ${"x".repeat(48)}`])
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 24);
  assert.equal(f.status, "fail");
  assert.match(
    f.examples[0],
    /12 different values all stop at exactly 51 characters/
  );
});

test("check 24: a trailing semicolon is how these list fields end, not truncation", () => {
  const t = table(
    ["Name", "career opportunities"],
    [
      ["A", "Law;\nJudiciary;\nNotary;"],
      ["B", "Banking;\nInsurance;"],
      ["C", "Teaching;"]
    ]
  );
  assert.equal(
    find(scan(t, options({ keys: ["Name"] })).findings, 24).status,
    "pass"
  );
});

test("check 25: a label field holding a paragraph is an outlier against its own column", () => {
  const t = table(
    ["Name", "Title"],
    [...rows(9, i => [`A${i}`, "Computer Science"]), ["A9", "x".repeat(400)]]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 25);
  assert.equal(f.status, "fail");
  assert.match(f.examples[0], /Title: median 16 chars/);
});

test("check 25: the count is every outlier, not just the ones named as examples", () => {
  const t = table(
    ["Name", "Title"],
    [
      ...rows(20, i => [`A${i}`, "Computer Science"]),
      ...rows(5, i => [`B${i}`, "x".repeat(400)])
    ]
  );
  const f = find(
    scan(t, options({ keys: ["Name"], maxExamples: 2 })).findings,
    25
  );
  assert.match(f.examples[0], /5 values over 200/);
});

test("check 27: newlines, padding, non-breaking spaces and runs of spaces", () => {
  const t = table(
    ["Name", "Notes"],
    [
      ["A", "line\nbreak"],
      ["B", " padded "],
      ["C", "non\u00a0breaking"],
      ["D", "two  spaces"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 27);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /line break/);
  assert.match(f.detail, /leading or trailing whitespace/);
  assert.match(f.detail, /non-breaking space/);
  assert.match(f.detail, /run of spaces/);
});

test("check 32: expiring parameters and malformed URLs, without touching the network", () => {
  const t = table(
    ["Name", "URL"],
    [
      ["A", "https://x.test/p?utm_source=news"],
      ["C", "not a url"],
      ["D", "https://x.test/law"]
    ]
  );
  const f = find(scan(t, options({ keys: ["Name"] })).findings, 32);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /not a valid absolute URL/);
  assert.match(f.detail, /session or campaign parameter/);

  const clean = scan(
    table(["Name", "URL"], [["A", "https://x.test/law"]]),
    options({ keys: ["Name"] })
  );
  assert.equal(find(clean.findings, 32).status, "cant_tell");
});

test("check 32: a year or season in the path is not reported at all", () => {
  for (const url of [
    "https://x.test/catalog-2025-2026/law",
    "https://x.test/2026/09/intake",
    "https://x.test/season-2026/law",
    "https://x.test/2026-spring/law",
    "https://x.test/homes/1998"
  ]) {
    const f = find(
      scan(table(["Name", "URL"], [["A", url]]), options({ keys: ["Name"] }))
        .findings,
      32
    );
    assert.equal(f.status, "cant_tell", url);
    assert.doesNotMatch(
      [f.detail, ...f.examples].join(" "),
      /year|period|rollover/i,
      url
    );
  }
});

test("check 31: a byte-for-byte identical re-export is a blocker", () => {
  const before = table(["Name", "Price"], [["A", "1"]], "round-1.csv");
  const after = table(["Name", "Price"], [["A", "1"]], "round-2.csv");
  const f = compareToPrevious(before, after, options({ keys: ["Name"] }));
  assert.equal(f.status, "fail");
  assert.equal(f.blocker, true);
  assert.match(f.detail, /identical to round-1.csv/);
});

test("check 31: a file that moved reports what moved and what did not", () => {
  const before = table(
    ["Name", "Price", "Duration"],
    [
      ["A", "1", "3"],
      ["B", "2", "4"]
    ],
    "round-1.csv"
  );
  const after = table(
    ["Name", "Price", "Duration"],
    [
      ["A", "9", "3"],
      ["C", "2", "4"]
    ],
    "round-2.csv"
  );
  const f = compareToPrevious(before, after, options({ keys: ["Name"] }));
  assert.equal(f.status, "cant_tell");
  assert.ok(f.examples.includes("1 record added"));
  assert.ok(f.examples.includes("1 record removed"));
  assert.ok(f.examples.includes("Price: 1 value changed"));
  assert.ok(
    f.examples.some(e =>
      e.startsWith("unchanged in every record: Name, Duration")
    )
  );
});

test("a trimmed finding says how many columns it found, not just the ones it prints", () => {
  // Slicing the findings rather than the examples would report 3 affected columns
  // when it had found 12: a run reporting less than it found.
  const columns = [
    "Name",
    ...Array.from({ length: 12 }, (_, i) => `field ${i}`)
  ];
  const t = table(
    columns,
    rows(12, i => [
      `A${i}`,
      ...Array.from({ length: 12 }, () => (i % 2 === 0 ? "Onsite" : "onsite"))
    ])
  );
  const f = find(
    scan(t, options({ keys: ["Name"], maxExamples: 3 })).findings,
    23
  );
  assert.equal(f.status, "fail");
  assert.match(f.detail, /12 column readings, 6 shown/);
  assert.equal(f.examples.length, 6);
});

test("the judgement list covers every check the script cannot settle, with pointers", () => {
  const t = table(
    ["Name", "Price", "URL"],
    rows(12, i => [`A${i}`, i < 3 ? "1200" : "", `https://x.test/${i}`])
  );
  const result = scan(t, options({ keys: ["Name"] }));
  const settled = new Set(result.findings.map(f => f.check));
  const judged = new Set(result.judgement.map(j => j.check));

  // All 32, check 31 included: it must be named even when no previous file was
  // passed, and check 11 must be named even when it is switched off, or a report
  // can look complete without them.
  for (let check = 1; check <= 32; check++) {
    assert.ok(
      settled.has(check) || judged.has(check),
      `check ${check} is in neither list`
    );
  }
  assert.match(
    result.judgement.find(j => j.check === 31)!.pointer,
    /--compare-to/
  );
  assert.match(result.judgement.find(j => j.check === 14)!.pointer, /Price/);
  assert.ok(result.sample.length > 0);

  // 21 and 22 emit findings for the shapes a scan can see. A pass or fail
  // there is not the whole check, so they stay on the report's judgement list.
  const reported = judgementFor(result, result.findings);
  assert.ok(reported.some(j => j.check === 21));
  assert.ok(reported.some(j => j.check === 22));
});

test("check 22: a name-noise rule with Unicode-aware edges does not split an accented word", () => {
  // `\b` treats an accented letter as a word edge, so /\bprograma\b/ would match inside
  // "Programação". Rules for names outside plain ASCII need \p{L} lookarounds and the
  // u flag, and the scanner must apply them exactly as given.
  const fieldRules = {
    nameColumn: "product name",
    categoryColumn: "type",
    misplacedValues: [],
    nameNoise: [
      {
        pattern: /(?<!\p{L})(?:programa|kit)(?!\p{L})/iu,
        describedAs: "a type word"
      }
    ]
  };
  const names = scan(
    table(
      ["type", "product name"],
      [
        ["Software", "Programação"],
        ["Software", "PROGRAMAÇÃO"],
        ["Bundle", "Programa Completo"],
        ["Bundle", "Starter Kit"]
      ]
    ),
    options({ keys: ["product name"], fieldRules })
  );
  const f = find(names.findings, 22);
  assert.equal(f.status, "fail");
  assert.match(f.detail, /2 names carry words the field rules strip/);
  assert.equal(
    f.examples.some(e => e.includes("Programação")),
    false
  );
  assert.ok(f.examples.some(e => e.includes("Programa Completo")));
  assert.ok(f.examples.some(e => e.includes("Starter Kit")));
});

test("check 30: copied pairs, repeated long text and near-empty rows are listed, not failed", () => {
  const rules = {
    misplacedValues: [],
    distinctColumnPairs: [
      {
        columns: ["member price", "non-member price"] as [
          string,
          string
        ],
        describedAs: "copied"
      }
    ]
  };
  const block =
    "Special terms: members and partner companies get special terms on every order";
  const rows = Array.from({ length: 10 }, (_, i) => [
    `C${i}`,
    i < 2 ? "697€" : `${i}00€`,
    i < 2 ? "697€" : "",
    i < 6 ? block : `own ${i}`,
    "x"
  ]);
  rows.push(["Hub", "", "", "", ""]);
  const result = scan(
    table(
      [
        "product",
        "member price",
        "non-member price",
        "offers",
        "store"
      ],
      rows
    ),
    options({ keys: ["product"], fieldRules: rules, maxExamples: 20 })
  );
  const f = find(result.findings, 30);
  assert.equal(f.status, "cant_tell");
  assert.match(f.detail, /2 rows with member price = non-member price/);
  assert.match(
    f.detail,
    /repeated across rows/,
    "repeated text is reported beside the mirrors"
  );
  assert.match(
    f.detail,
    /under 25% filled/,
    "near-empty rows are reported beside the mirrors"
  );
  assert.ok(f.examples.some(e => e.includes("Special terms")));
  assert.ok(f.examples.some(e => e.includes("Hub")));

  const noPairs = scan(
    table(
      [
        "product",
        "member price",
        "non-member price",
        "offers",
        "store"
      ],
      rows
    ),
    options({ keys: ["product"], maxExamples: 20 })
  );
  const g = find(noPairs.findings, 30);
  assert.equal(g.status, "cant_tell");
  assert.ok(g.examples.some(e => e.includes("on 6 of 11 rows")));
  assert.ok(g.examples.some(e => e.includes("Hub")));

  const clean = scan(
    table(
      ["product", "store"],
      [
        ["A", "North"],
        ["B", "South"]
      ]
    ),
    options({ keys: ["product"] })
  );
  assert.equal(find(clean.findings, 30).status, "pass");
});
