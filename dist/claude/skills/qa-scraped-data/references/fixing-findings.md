# Where a finding gets fixed

This skill reports defects. It does not change robots or tables, and it never edits the file. But
a finding is only useful if it says where the fix belongs, because the two places cost very
different amounts: a table fix changes how captured data is shown and needs no new run, while a
robot fix changes what is captured and needs the affected pages run again, which spends credits.

Write the classification next to each finding. Then hand over to the `scrape-dataset` skill,
which covers table fixes and robot fixes. Both kinds need the user's agreement before anything
changes.

## Table fix, robot fix, or export scope

| What the finding looks like | Where it is fixed | In `scrape-dataset` |
|---|---|---|
| Line breaks, padding, captions, unit words, merged values, inconsistent case or vocabulary (checks 17, 20, 23, 27) | Table: a formula column over the existing capture | Table columns and exports |
| A value that needs a different written form, such as a date Excel would convert (check 11) | Table: a formula column | Table columns and exports |
| Wrong header name, a raw capture or input parameter showing in the file, a duplicate header (checks 4, 5) | Table: rename, hide, or rebuild the column | Table columns and exports |
| Rows that should not be in the file: old runs, test URLs, duplicates from several tasks per input (checks 2, 6, 7) | Export scope: filter the tasks the export covers. Do not delete data | Table columns and exports |
| A field the page prints and no capture holds (checks 3, 14) | Robot: add the capture, then run the affected pages again | Training and running |
| A field captured from the wrong element, or a container instead of the label (checks 21, 25) | Robot: retrain it so the column points at the right element, then run again | Training and running |
| A list cut short, records missing from a listing, a whole category absent (checks 12, 13, 24) | Robot: pagination, the list capture, or the inputs it runs on | Training and running |
| The wrong language or region (check 9) | Robot: its inputs or location settings | Training and running |
| A value the source does not publish, or publishes only inside a PDF or Word file | Nowhere. Record it as not published in the QA log | none |

## How to tell which it is

Read what one affected task actually captured (operation `tasks`, fields `capturedTexts` and
`capturedLists`, see [getting the data](getting-the-data.md#reading-tasks-directly)) and open
the page.

- **The capture holds the value, in a messy form**: table fix.
- **The capture is empty, or holds a neighbouring block, and the page prints the value**: robot
  fix.
- **The capture is empty and the page does not print the value**: not a defect. Record it.

**Assume table until proven robot.** Most findings about how a value reads are formatting, and a
table fix costs nothing to run. Classify a finding as a robot fix only after opening the page and
confirming the value is not in any capture.

## Rules that keep a fix from creating the next finding

- **A formula never carries a value that is printed on a page.** A branch per URL, or a typed
  constant, freezes today's text, goes stale on the next run and hides the gap from the next
  reader. If the page prints it, the fix is a capture. Flag any such formula under check 26.
- **A partial fill rate points at the capture.** A column filled for one page template and
  empty for another is a selector that fits one layout. Say which template is empty: the robot
  fix needs one page per template, not one page.
- **One robot version per file.** When a robot fix changes its captures, the affected pages
  need to be run again on the new version and the export scoped to those tasks. Mixing tasks
  from two versions in one export puts two sets of columns in one file.
- **A fix covers the whole column.** A defect reported on three rows is usually present on
  every row with the same shape. Report the count for the whole file so the fix is not scoped
  to the rows first noticed.
- **"Not fixable" needs the same evidence as a fix.** Before recording a field as not published,
  check the record's own page, the listing or catalogue that links to it, and any same-site
  page one click away, and name the pages you opened.

## After the fix

A fix is not done when the robot or table changed. It is done when a new export shows it:

1. Export again with the same scope as the file that was checked.
2. Run `qa-scan` on the new file with `--compare-to <previous file>` (check 31).
3. Confirm every reported defect moved, on every affected row, and that nothing else did.
4. Re-run the judgement checks on the columns that changed.
