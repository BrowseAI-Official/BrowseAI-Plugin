/**
 * Assertions on the primitives the checks are built from.
 *
 * These are the patterns that decide whether a clean file gets a finding against it,
 * which is the failure mode that makes a checker get ignored. So each one is pinned in
 * both directions: the variant it must catch, and the value it must leave alone.
 *
 * Run from the skill directory: node --test scripts/*.test.ts
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
  columnIndex,
  detectMojibake,
  indexTable,
  isAllCaps,
  isLinkColumnName,
  isNumericish,
  normaliseText,
  normaliseVocab,
  profileColumns,
  sameColumnName,
  urlAncestors,
  type ScanOptions
} from "./detect.ts";
import type { Table } from "./table.ts";

const table = (columns: string[], rows: string[][]): Table => ({
  path: "/tmp/d.csv",
  name: "d.csv",
  format: "csv",
  columns,
  rows,
  notes: []
});

const options = (over: Partial<ScanOptions> = {}): ScanOptions => ({
  keys: [],
  maxExamples: 3,
  siblings: [],
  ...over
});

test("numbers survive currency symbols, thousands separators and both decimal marks", () => {
  for (const value of [
    "1234",
    "1.234,00",
    "1,234.00",
    "€ 1 234",
    "12%",
    "-3.5",
    "1’234"
  ]) {
    assert.equal(isNumericish(value), true, value);
  }
  for (const value of [
    "",
    "n/a",
    "1200 EUR per year",
    "Honours",
    "4 years",
    "2025-01-01"
  ]) {
    assert.equal(isNumericish(value), false, value);
  }
});

test("vocabulary normalisation collapses case, accents, spacing and plurals", () => {
  assert.equal(normaliseVocab("Full-Time"), normaliseVocab("fulltime"));
  assert.equal(normaliseVocab("Crédits"), normaliseVocab("credits"));
  assert.equal(normaliseVocab("Campus"), normaliseVocab("Campu"));
  assert.equal(normaliseVocab(" ONLINE "), normaliseVocab("Online"));
  assert.notEqual(normaliseVocab("Onsite"), normaliseVocab("Online"));
});

test("text normalisation keeps word boundaries, which the caption check depends on", () => {
  assert.equal(normaliseText("Duration (years)"), "duration years");
  assert.equal(normaliseText("Annual Price"), "annual price");
  assert.notEqual(normaliseText("Total Price"), normaliseText("TotalPrice"));
});

test("mojibake is recognised, and clean accented text is left alone", () => {
  assert.match(detectMojibake("Studies in NursÃ­ng") ?? "", /Latin-1/);
  assert.equal(
    detectMojibake("itâ€™s"),
    "UTF-8 punctuation read as Latin-1 (â€™, â€œ)"
  );
  assert.match(detectMojibake("pre\ufffdo") ?? "", /replacement character/);
  for (const clean of [
    "Studies in Nursing",
    "Universität",
    "Ostrów",
    "日本語",
    "1.200,00 €"
  ]) {
    assert.equal(detectMojibake(clean), null, clean);
  }
});

test("URL ancestors stop at the origin and ignore the query string", () => {
  assert.deepEqual(urlAncestors("https://x.test/a/b/c?d=1"), [
    "https://x.test/a/b",
    "https://x.test/a",
    "https://x.test"
  ]);
  assert.deepEqual(urlAncestors("https://x.test/"), []);
  assert.deepEqual(urlAncestors("not a url"), []);
});

test("column names are compared on case and surrounding space, and nothing else", () => {
  // Headers are identical across file formats when they all come from table
  // exports, so there is no camelCase or snake_case twin to fold to. A header that
  // really is spelled differently is a different column and check 4 should say so.
  assert.ok(sameColumnName("Product Name", "product name"));
  assert.ok(sameColumnName("  product name  ", "product name"));
  assert.ok(!sameColumnName("productName", "product name"));
  assert.ok(!sameColumnName("product_name", "product name"));

  assert.equal(columnIndex(["Origin URL", "Product Name"], "product name"), 1);
  assert.equal(columnIndex(["Origin URL", "Product Name"], "productName"), -1);
});

test("link column names match the header as written, without splitting camelCase", () => {
  for (const name of ["Origin URL", "source_url", "Brochure link", "webpage"]) {
    assert.equal(isLinkColumnName(name), true, name);
  }
  for (const name of [
    "originUrl",
    "SourceURL",
    "DetailUrl",
    "webUrl",
    "ProductLink",
    "ListingURL",
    "product name",
    "modality",
    "urlaub",
    "linkedin profile text",
    "MLSNo",
    "CoListingAgentName"
  ]) {
    assert.equal(isLinkColumnName(name), false, name);
  }
});

test("capitals are recognised for the mixed-convention check, digits and punctuation aside", () => {
  for (const value of [
    "LAW STUDIES",
    "BUSINESS AND LAW",
    "ENGINEERING (2026)"
  ]) {
    assert.equal(isAllCaps(value), true, value);
  }
  for (const value of [
    "Law Studies",
    "Business and law",
    "60",
    "3.500€",
    "eBay"
  ]) {
    assert.equal(isAllCaps(value), false, value);
  }
});

test("link columns are found by name, and the key falls back to the first column", () => {
  const t = table(
    ["Product", "Source URL", "Brochure link"],
    [["A", "u", "b"]]
  );
  const byName = indexTable(t, options());
  assert.deepEqual(byName.keyIndexes, [0]);
  assert.deepEqual(byName.urlIndexes, [1, 2]);

  const explicit = indexTable(
    t,
    options({ keys: ["Product"], urlColumns: ["Source URL"] })
  );
  assert.deepEqual(explicit.urlIndexes, [1]);

  // A key naming a column the file does not have must not silently become column 0.
  assert.deepEqual(indexTable(t, options({ keys: ["Nope"] })).keyIndexes, []);
});

test("a row label carries the key so a finding can be looked up in the sheet", () => {
  const t = table(
    ["Product", "Price"],
    [
      ["Computer Science", "1"],
      ["", "2"]
    ]
  );
  const index = indexTable(t, options({ keys: ["Product"] }));
  assert.equal(index.label(0), "row 2: Computer Science");
  assert.equal(index.label(1), "row 3");
});

test("the column profile reports fill, spread and the inconsistencies worth reading", () => {
  const t = table(
    ["Price", "Modality", "URL"],
    [
      ["1.200,00 €", "Onsite", "https://x.test/1"],
      ["1200.00", "Online", "https://x.test/2"],
      ["on request", "Online", "https://x.test/3"],
      ["", "Online", "https://x.test/4"]
    ]
  );
  const [price, modality, url] = profileColumns(
    t,
    indexTable(t, options({ keys: ["Price"] }))
  );

  assert.equal(price.filled, 3);
  assert.equal(price.fillRate, 0.75);
  assert.ok(price.flags.includes("mixed number and text"));
  assert.ok(price.flags.some(f => f.startsWith("currency symbol on 1 of 3")));
  assert.ok(
    price.flags.includes("both comma and point used as the decimal mark")
  );

  assert.equal(modality.distinct, 2);
  assert.equal(modality.flags.length, 0);
  assert.deepEqual(url.flags, ["read as a link column"]);
});
