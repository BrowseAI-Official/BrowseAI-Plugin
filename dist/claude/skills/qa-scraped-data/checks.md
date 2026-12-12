# Data QA checks

Thirty-two checks in four tiers, cheapest first. Each one is a failure mode of extracted data and
can be run against any source.

**Blockers**: 1, 2, 3, 4, 5 and 31, plus 15 where the user states a coverage bar and 11 where the
file will be opened in Excel. A file with an open blocker is not ready to use.

Every check returns `pass`, `fail` or **`can't tell`**, each with the evidence behind it.
**`can't tell` is a finding, not a pass.**

**Settled by** on each check says how to run it:

| Marker | Meaning |
|---|---|
| `qa-scan` | The script settles it across the whole file: `node scripts/qa-scan.ts` (see [scripts/README.md](scripts/README.md)) |
| `source index` | Needs a count from the source's own listing, then arithmetic |
| `source open` | Needs the source page open beside the file. Judgement |
| `expectation` | Needs something only the user can supply: the expected schema, the request list, a selection rule, or what a fix was meant to change |

Contents: [Tier 1: file and format](#tier-1-file-and-format) (1 to 11) ·
[Tier 2: completeness](#tier-2-completeness) (12 to 15) ·
[Tier 3: field accuracy](#tier-3-field-accuracy) (16 to 30) ·
[Tier 4: regression and hygiene](#tier-4-regression-and-hygiene) (31, 32) ·
[Working the list at volume](#working-the-list-at-volume)

---

## Tier 1: file and format

Run these first. They are the cheapest to check and the most damaging to miss, because a reader
who opens a file like this stops trusting everything else in it.

### 1. The file opens and is in the expected format. Blocker

- **Looks like**: an export that never reached `done`, a download that is an error page or an
  empty file, a `.csv` that is really a zip, or JSON where CSV was asked for.
- **Check**: open the file the reader will actually open, not a different copy. For a Browse AI
  export, confirm its `state` is `done` and download from `fileUrls`. A CSV export of a robot
  with more than one table arrives as a zip with one file per table: unzip it and check each
  file. Confirm the extension and the content agree with the format that was asked for.
- **Settled by**: `expectation` for the format, then opening the file. `qa-scan` exits `3` on a
  file it cannot read.

### 2. The data is for the subject that was requested. Blocker

- **Looks like**: rows from a neighbouring section of the site, from a different robot, or from
  inputs nobody asked for (test URLs, an earlier run's pages) mixed in with the requested ones.
- **Check**: confirm the robot, the site and the inputs behind the file. Read the robot's origin
  URL and the tasks' `inputParameters`, and match them against the request. Where the source has
  sibling sections, confirm the records belong to the one named and not to its parent.
  An unfiltered export holds every task the robot ever ran, so check how the export was scoped
  ([getting the data](references/getting-the-data.md#which-rows-you-are-looking-at)).
- **Settled by**: `expectation` for what was asked, `source open` for the match

### 3. No column is empty across the whole file. Blocker

- **Looks like**: headers present, the first few fields populated, and one or more columns blank
  on every record.
- **Check**: count populated cells per column and flag any column at or near zero.
- **Settled by**: `qa-scan`, with `--not-published` for fields already established as unpublished

**An empty column is a candidate, not a finding.** The scan cannot tell a selector that stopped
matching from a field the source never had. Both arrive as 0 filled, and they call for opposite
actions. Do not report a field as missing, or as not published, until you have opened pages.

How to check, per column: open one page per distinct value of the category column (or a handful
of varied pages where there is no category). For each candidate field, come back with one of:

- *published*, with the text quoted and the section of the page it sits in;
- *not published*, having read n pages, named;
- *could not read the page*.

Read the whole page, per check 14. A field that is genuinely not published is established once,
recorded in the QA log's not-published table ([templates/QA-LOG.md](templates/QA-LOG.md)), and
passed to `--not-published` on later runs. Anything not on that list and empty on every record
is still a blocker.

**A partially filled column is the stronger signal.** If a column is filled on some rows and
empty on others, split the fill rate by category, section or page template before concluding
anything. Filled for one template and empty for another usually means the capture reaches one
layout and not the other.

### 4. The schema matches what was expected. Blocker

- **Looks like**: fields missing, renamed or duplicated relative to the schema the user expects.
- **Check**: diff the header row against the expected schema. A field the schema does not list
  is a scope question to raise, not something to drop or add quietly.
- **Settled by**: `qa-scan --schema`, against the schema from `expectation`

**Never infer the schema from the file's own header.** A file always matches itself. If the user
has not given a schema, ask for one or mark this check `can't tell`.

**Duplicate header names are this check.** A table can end up with two columns of the same name,
for example a raw capture and a formula column both called `brand`. Hiding by name cannot
separate them. Report both and which one holds the intended value.

**Column order is reported, never failed.** A schema usually lists names, not positions.
`qa-scan` prints an order difference as a note. Raise it only if the user says order matters.

### 5. No pipeline columns left in the file. Blocker

- **Looks like**: row-position columns, raw capture columns that were meant to be hidden (in the
  `scrape-dataset` convention these start with `_`), input parameters, task or run ids, debug
  fields.
- **Check**: read the header as the reader will, from the first column. Anything that exists for
  the extraction rather than for the reader should be hidden in the table before export.
- **Settled by**: `qa-scan`, confirmed against the expected schema

**A source URL column is the likeliest false positive.** Many users want it. Where a schema is
supplied, check 4 carries the verdict on any column the schema does not list, so `qa-scan`
classifies here and does not fail. This check earns its keep when there is no schema to diff
against, and then it returns `can't tell` rather than `fail`: ask before calling a column a
leftover.

### 6. Every row is a record, not navigation

- **Looks like**: index and listing pages, filtered search URLs, section anchors of a page
  already present, or a header row captured as data.
- **Check**: scan for rows whose identifying field is blank, whose URL carries a filter
  parameter or a fragment, or whose URL is the parent of other rows.
- **Settled by**: `qa-scan`

A query string alone is not navigation. Plenty of sources address real detail pages as `?id=41`.
`qa-scan` flags only filter-shaped parameters (`q`, `search`, `page`, `sort` and similar).

### 7. No duplicate records

- **Looks like**: the same item twice, or several rows sharing one name where the source has
  distinct items.
- **Check**: group by the natural key and by URL. They mean different things. The same URL twice
  is the same page captured twice, usually because the export kept more than one task per input.
  The same key twice with different URLs may be two real records, so open the pair.
- **Settled by**: `qa-scan --key`, then `source open` on the pairs

### 8. Character encoding is intact

- **Looks like**: accented and non-Latin characters arriving as replacement sequences or stray
  symbols mid-word (`Ã©` for `é`).
- **Check**: scan text fields and headers for known mojibake sequences.
- **Settled by**: `qa-scan`

Someone quoting mojibake back at you is not proof the file is broken. A UTF-8 CSV without a
byte-order mark opened by double-click in Excel shows exactly that. Read the file's bytes before
reporting a defect. If they are clean, the answer is how to open it (Data > From Text/CSV, UTF-8).

### 9. The content is in the requested language

- **Looks like**: a source that publishes in several languages, captured in the wrong one because
  the site's default differs from what was asked for.
- **Check**: confirm the language or region the robot ran with matches the request, and
  spot-check a text field that would differ between variants.
- **Settled by**: `source open`

### 10. One unambiguous file

- **Looks like**: a folder holding several files with no indication which is current, or a
  versioned name (`_v2`, `final`, `copy`) next to an older sibling.
- **Check**: there should be exactly one current file per dataset. If a file was superseded, say
  which one is current rather than leaving the reader to choose.
- **Settled by**: `qa-scan` when the sibling files are passed together, otherwise list the folder

**Where the same data exists in two formats, compare the pair.** A CSV and a JSON of the same
export should hold the same records. Both can parse and still disagree, for example when they
were exported at different times or with different filters. Scan both and diff the reports
([scripts/README.md](scripts/README.md#worked-examples)), then compare row keys and row counts.

### 11. Every value survives opening in Excel. Blocker where the file is opened in Excel

- **Looks like**: a reader reporting `#####`, a date with `00:00` attached, a range or a fraction
  turned into a date, a code missing its leading zero, or a long number in scientific notation.
  The file is correct. Excel converted the cell on open.
- **Check**: every cell outside link columns, whole-cell: numeric dates (`07-09-2026`, ISO, with
  or without a time), month-name dates (`Sep-26`, `7 September 2026`), times, `N-N` and `N/N`
  pairs (`5-15`, `1/2`), codes of four or more digits with a leading zero, numbers of twelve or
  more digits, scientific notation, and a leading `=`, `+`, `@`, or `-` before a letter. A date
  inside a sentence is safe.
- **Fix to recommend**: a table formula column that writes the value in a form Excel leaves
  alone (`7th of September 2026`, `5 to 15`). See the `scrape-dataset` skill. Telling the reader how
  to open the file does not hold: the next person opens it by double-click again.
- **Settled by**: `qa-scan`, only when the field rules set `"openedInExcel": true`.
  `excelSkipColumns` exempts a column the reader wants as a real Excel date. When the rule is
  off the report lists this check as not run. Ask the user how the file will be opened.

---

## Tier 2: completeness

Whether the file covers what the source actually publishes. Count rather than sample: coverage is
reported as a ratio.

### 12. Record count reconciles against the source's own index

- **Looks like**: fewer records than the source lists, often a clean fraction because only the
  first page of results was followed.
- **Check**: take the count from the source's own listing, per category where it has them, and
  compare. Report the ratio.
- **Settled by**: `source index`, then `qa-scan --expect-rows`

A coverage pass has three conditions. Miss one and the result is `can't tell`, not `pass`:

- **The numerator comes from the robot's own run as it is configured.** A union of one-off
  runs, hand-fed URLs or a test copy is not what the next scheduled run will produce.
- **The denominator is the source's own count**: the site's "N results", its sitemap, a category
  total. Never an estimate.
- **It is counted on the file itself.** Count rows in the file. An export's `totalRowsCount` can
  differ from the rows in the file.

Related cases:

- *The previous export's URL list is not the source index.* Re-running on those URLs cannot find
  items that file never had.
- *A recurring source at 0 rows, or far below its last run, while the page is up* usually means
  the page changed under the selector. Compare the latest task's item count with the previous
  run's.
- *A task that was retried is not a miss.* Browse AI retries failed tasks. Count coverage from
  the final attempt, not from an earlier attempt that has a `retriedByTaskId`.

### 13. No whole category is silently absent

- **Looks like**: one or two categories captured in full and others missing entirely, usually
  the ones reached through a different navigation path.
- **Check**: list the categories the source offers, then confirm each appears in the file. A
  category with zero records is either a real zero or a miss, and the report has to say which.
- **Settled by**: `source index`, then `qa-scan --category --expect`

### 14. Fields that sit one click deeper are followed, where they can be extracted

- **Looks like**: a field blank across many records although the source publishes it behind an
  expand control, a tab, or a same-site page one or two clicks away.
- **Check**: open one record per distinct category value, end to end, including expand controls,
  tabs and same-site pages one or two clicks deeper. Then decide whether the blank is a defect:
  a published value is a defect only when a robot can also select it reliably (a stable label
  next to it, pages that share a structure, or a value a table formula can derive from something
  already captured). Text that sits in a different hand-built layout on every page is not
  reliably selectable. Text that exists only inside a PDF or Word file is not extracted by
  Browse AI robots, so it is a limit to state, not a capture gap.
- **Settled by**: `source open`, on every column `qa-scan` reports as empty or sparse

**Searching the page for the words you expect is not this check, and generalising from a few
pages is not either.** A value under a different label, in a collapsed section or in a sidebar
is missed by a search and found by reading. The same word can also belong to a different field
on the same page.

**A button or a tab is still one click deeper.** A static fetch of the page does not show
content that loads after a click. Two shapes: a control that opens a separate URL, and one that
reveals content on the same URL. Before calling a field unpublished, click the control and
record what it opens.

**Record what is genuinely not published.** Once a field is established as not published, or as
published but not reliably selectable, put it in the QA log's not-published table with the pages
you read. Later runs then pass it to `--not-published` and stop re-reporting it. In a chain of
two robots (one that picks pages, one that reads them), an empty field is not a finding until
you have checked whether a page the first robot did not pick holds it.

### 15. Coverage is measured against what was requested, per segment. Blocker where the user states a bar

- **Looks like**: every requested item present somewhere, but one region, store, site or input
  group returning a fraction of them. A file-wide count hides it.
- **Check**: when the user supplied the list of items to fetch (a bulk run's input list, a list
  of URLs or SKUs), count returned over requested for **every segment separately**. Use the
  user's unit and matching rule: their unit may be SKU plus size, and an item returned under a
  different key may be a miss in their count. Report each segment below their bar.
- **How it differs from 12**: 12 counts against the source's own index. 15 counts against what
  the user asked for. Run both where both exist.
- **Settled by**: `expectation` (the request list). `qa-scan` does not run it. For a bulk run,
  compare the run's task count and statuses with the input list
  ([getting the data](references/getting-the-data.md#reading-tasks-directly)).

---

## Tier 3: field accuracy

Whether each value is the right value, in the right field, in the shape that was asked for.

### 16. Unit and type match the label the source uses

- **Looks like**: a figure filed under a field whose meaning differs from the source's own
  wording, for example a yearly amount sitting in a monthly field.
- **Check**: read what the source calls the value, then confirm the field carries that meaning.
  **Never recommend converting between units** to make a value fit a field that happens to
  exist. A value belongs in the field for the period or unit the source publishes it in. If the
  schema has no such field, that is a schema question.
- **Settled by**: `source open`. `qa-scan` flags mixed types, currency symbols and decimal
  separators that appear in only some rows of a column. Dates Excel re-parses are check 11.

### 17. Composite values are split into their fields

- **Looks like**: two or more distinct values concatenated in one cell, such as a base amount
  with surcharges, or a range collapsed into prose.
- **Check**: each field holds one value. If the source only publishes them together and the
  schema has no home for the parts, raise it as a schema question.
- **Settled by**: `source open`

### 18. The variant rule is applied consistently

- **Looks like**: the source offers several values for the same field (by audience, region or
  tier) and different records pick different ones.
- **Check**: confirm the selection rule the user expects and test it on every record. Where no
  rule exists, flag it once rather than guessing per record.
- **Settled by**: `expectation` for the rule, `source open` for how it was applied

### 19. The value is the information, not a link to it

- **Looks like**: a field holding a URL where the content was asked for, most often on
  call-to-action, terms and pricing fields.
- **Check**: a link belongs only in fields defined to hold one. Everywhere else the value itself
  should be captured.
- **Settled by**: `qa-scan` (pass `--url-column` for the columns meant to hold links)

### 20. Label text is stripped from the value

- **Looks like**: the field repeats its own caption (`Duration: 3 years` under `Duration`), or
  carries the source's caption (`Price (members): 3.500€` under a price field), or keeps a unit
  word the field already implies.
- **Check**: confirm each value would stand alone in a spreadsheet column with that header.
- **Settled by**: `qa-scan` for both caption shapes, `source open` for the rest

`qa-scan` flags "caption: value" only where the remainder looks like a value, since a title can
legitimately read "History: Early Modern Europe". The heuristic counts values per column, so
read the count as well as the flag: a field defined to hold free text with labels in it
legitimately looks like a caption.

### 21. No field carries another field's content

- **Looks like**: text that plainly belongs elsewhere, such as a fee inside a description field,
  contact details in a category field, or an image filename where a name belongs.
- **Check**: read down each column and ask whether every value is the same kind of thing. A
  single mismatch usually means the selector matched a neighbouring block.
- **Settled by**: `qa-scan --field-rules` for the shapes written down for this dataset, `source
  open` for everything else, on the columns `qa-scan` reports as mixed

The scanner holds no vocabulary of its own. A field rules file names a column and the shape of
value that does not belong in it ([scripts/README.md](scripts/README.md#field-rules)). Without
it this check is `can't tell`, not a pass.

### 22. Category and name are not conflated

- **Looks like**: the category prefixed to the name (`Sedan Model X` beside a category of
  `Sedan`), the name bleeding into the category field, or the two fused with no separator.
- **Check**: the category field holds only categories from the source's own set, and the name
  field holds only the name. Check that any stripping is consistent across the file: a formula
  that strips a prefix on one row and leaves a variant of it on the next is a defect.
- **Settled by**: `qa-scan --field-rules`, which fails a row whose name starts with that same
  row's category value or matches a `nameNoise` pattern (type words, years, edition tags).
  `source open` for the rest

Needs only the two column names (`nameColumn` and `categoryColumn` in the field rules, or
`--category`), so it works in any language.

### 23. Controlled vocabulary is normalised

- **Looks like**: the same concept written several ways across the file: translations of the
  same term, singular against plural, inconsistent case (`LAW` beside `Law`).
- **Check**: list the distinct values per controlled field. Anything above the number of real
  categories is a normalisation problem. Two conventions in one column count even where no two
  values collide exactly: a sentence-case list mixed with an all-caps one sorts and pivots as
  two vocabularies.
- **Settled by**: `qa-scan`

Do not put a cardinality limit on this check when running it by hand. A normalisation problem
large enough to matter is exactly what pushes a column over any threshold.

### 24. List values are complete

- **Looks like**: a field that should hold several items holding only the first, or trailing off
  mid-sentence.
- **Check**: compare against the source for the records where the list is longest. Truncation
  hides well when most records only have one item.
- **Settled by**: `qa-scan` finds the truncation signatures, `source open` confirms

Two shapes that are not truncation: a run of identical values at the column's maximum length is
a repeated constant, not a cap, and a trailing separator is not a cut-off where the source ends
every list item with one.

### 25. Value length fits the field

- **Looks like**: a short label field holding a paragraph, usually because the selector took the
  container rather than the label.
- **Check**: flag outliers by character count per column and check them against the source.
- **Settled by**: `qa-scan`

### 26. Values come from the page, not from the URL or from a typed constant

- **Looks like**: a field that agrees with the URL slug but contradicts the page, which happens
  where a source keeps old paths after reclassifying an item. Or the same label on every row
  where only some pages print it.
- **Check**: where a value could be inferred from the path, verify it against the page body on a
  few records. If you can see the table's formulas, treat any literal output (a branch per URL,
  a constant label the page does not print) as a defect unless the value appears nowhere on the
  site. A typed value goes stale on the next run and hides the gap.
- **Settled by**: `source open`. `qa-scan` names the URL columns to compare the values against.

### 27. No stray line breaks or padding inside values

- **Looks like**: a value split across two lines inside one cell, or leading and trailing
  whitespace that breaks matching and sorting.
- **Check**: confirm no cell contains a newline unless the field is defined to be multi-line,
  and no value is padded.
- **Settled by**: `qa-scan`

### 28. Cross-field rules hold on every row

- **Looks like**: each cell plausible alone, wrong together. A promotional price with no list
  price, a list price equal to the promotional price, a currency that is not the region's
  currency, a phone number or a site message where a price belongs.
- **Check**: ask which fields constrain each other, then run those rules over **every** row, not
  a sample. Compare prices as amounts (`472.00` equals `472.00€`) and read the currency from
  symbols and codes attached to the number (`555.00CHF`, `DKK1468`). A bare `$` is ambiguous
  outside the US: treat it as a question, not a pass or a fail.
- **Settled by**: `expectation` for the rules, then a pass over every row. `qa-scan` does not
  run cross-field rules.

A label derived from a policy (shipping "Free" or "Calculated", for example) needs the policy
page and the quoted rule behind each branch. An exception the policy names but does not list
cannot be inferred from product names, and a banner or a badge is not the policy. Report such a
label as unverified until the user confirms the rule.

### 29. A claim that a value is unavailable is verified, not trusted

- **Looks like**: "Not available", "Product not found", "Please inquire", or the same in the
  site's language, in a row where the live page shows a price. Or that status text sitting in a
  content field while a real value sits elsewhere in the row.
- **Check**: any filled price field with no digits is an unavailability claim, whatever the
  language. Open them, starting with items that do have a value in another segment of the same
  file, which is where the claims are most often wrong. Before accepting "not published" for a
  whole source, check its own index or catalogue as well as the detail pages: a value the
  listing holds and the detail page omits is a capture gap.
- **A response is not proof either way.** A 200 can be a soft "not found" page, a redirect to
  the home page, or an error message in the body. A login link in the header is not a login
  wall. Read what the page shows.
- **Settled by**: list them from the file, then `source open`. If the list is too long to open
  in full, sample per segment and say so.

### 30. Each record carries its own values

- **Looks like**: one column "repeated in all cells", or one audience's price sitting in another
  audience's column.
- **Check**: three shapes, each listed with its rows:
  - **Copied pairs**: the same value in two columns that should differ unless the source labels
    it for both (`distinctColumnPairs` in the field rules).
  - **Boilerplate**: one text of 40 or more characters on at least 5 rows and 15% of the file,
    usually a site-wide block captured instead of the record's own.
  - **Near-empty rows**: under 25% of the columns filled, often a hub page or another section's
    copy of the page.
- **Resolve**: open the page for each listed item. A copied pair is fine only where the page
  labels the figure for both. A repeated text is fine only where each page prints it. Anything
  else is a defect in the whole column, not only in the rows first noticed.
- **Settled by**: `qa-scan` lists them as `can't tell`, `source open` decides each

---

## Tier 4: regression and hygiene

Whether a corrected file actually moved, and only where it was meant to.

### 31. A re-export changed what it was meant to and nothing else. Blocker

Applies when this file replaces an earlier one, for example after a robot or table fix.

- **Looks like**: a new file that is byte for byte the old one, a fix that covered the rows
  someone pointed at and left the same defect on the rest of the column, or a fix that changed
  columns nobody asked to change.
- **Check**: diff every column against the previous file, keyed on the natural key. Then read
  the diff against what the fix was meant to do:
  - a defect that was reported and did not move is still open, so say so;
  - a column fixed on some rows only is not fixed, so print how many rows still carry the
    defect;
  - a change nobody asked for is a blocker until it is explained. Records can also change
    because the source changed between runs, so check the page before calling it a regression.
- **Settled by**: `expectation` (what was meant to change), then `qa-scan --compare-to <previous
  file>` for the identical-file test and the per-column diff. The diff shows what moved, not
  whether the right things moved, so the script returns `fail` for an identical file and
  `can't tell` otherwise, never `pass`.

### 32. Source locations are still valid

- **Looks like**: records pointing at pages that no longer exist, or URLs carrying a session or
  campaign parameter that will expire.
- **Check**: resolve every source URL and flag non-success responses.
- **Settled by**: `qa-scan --check-urls`

- **Do not report a year or a season in the path.** It reads as a risk and offers no fix: the
  source often publishes no stable URL to point at instead. A URL that has actually stopped
  resolving is the finding.
- **A 404 is a dead location. A connection or TLS failure is not.** Some sources serve a
  certificate chain a browser tolerates and a strict client rejects, and some hosts reset
  automated connections. `qa-scan` reports those as unchecked rather than broken.
- **A 200 is not always a live page.** Some sites return success with a "not found" body. On
  rows that are sparse, read the page before calling the URL live.

---

## Working the list at volume

Everything marked `qa-scan` can be settled across the whole file before anyone reads anything by
hand: checks 3, 4, 5, 6, 7, 8, 10, 12, 13, 19, 20, 21, 22, 23, 24, 25, 27, 30 and 32, plus 11
when the field rules switch it on. Checks 12 and 13 need a number from the source's own index
first, but that is still a count.

What is left needs the source open or an answer from the user: **1, 2, 9, 14, 15, 16, 17, 18,
26, 28, 29 and 31**. Checks **21 and 22** are only partly mechanical, so they stay on the
judgement list even after the script has reported on them. Checks **19, 20, 24 and 30** are found
by the script and confirmed against the source.

How to pick the records to open is in [SKILL.md](SKILL.md#step-5-judgement-pass): sample
deliberately rather than uniformly.
