---
name: build-table
description: >-
  Shapes a Browse AI robot's table into the output schema the user wants, using
  the Browse AI MCP server: adds, renames, hides and reorders columns, writes
  formula columns, tests each formula against real captured rows before saving
  it, and exports the table as CSV or JSON. Use when asked to clean, reformat,
  combine or split scraped fields, fix a column's values or heading, match an
  agreed list of columns, hide raw captures, or produce a CSV or JSON export of
  a robot's data.
---

# Building and editing a robot's table

A Browse AI table is a view over the robot's tasks, not a separate store. Every
task adds rows; the table decides how they look in the dashboard, in exports and
in a Google Sheets sync. Two things decide the output:

- **Formula columns** (also called calculated columns): a name plus a formula.
  These are the output schema: headings, order and values.
- **Hidden columns**: raw capture names kept out of the output.

Fixing a column is usually a formula change, not a new extraction. Line breaks,
labels, merged values, units, number formats and headings are all table work.
Only go to the `build-robot` skill when the value is not captured from the page
at all.

Connection, workspaces and the `browseai_query` basics are in the `browse-ai`
skill. Checking the finished data is the `qa-data` skill.

## Tools and consent

| Step | Tool |
|---|---|
| Read columns, hidden columns, existing formulas | `browseai_query` (operation `robot`) |
| Test a formula on real rows | `browseai_query` (field `dataTableCalculatedCells`) |
| Add, rename, hide, show or delete a column, change a formula | `browseai_update_table_configuration` |
| Export CSV or JSON | `browseai_create_data_table_export`, then `browseai_query` to poll |
| Recurring export | `browseai_create_scheduled_export`, `browseai_update_scheduled_export`, `browseai_control_scheduled_export` |

Reads and formula tests change nothing and do not run the robot. Writes need the
user's agreement first:

- **A table change is live at once** for the dashboard table, every later export
  and any Google Sheets sync on that robot. Before the first
  `browseai_update_table_configuration` call, tell the user which columns will be
  added, renamed, hidden, deleted or reformulated, and wait for a yes. One yes
  can cover a list of changes you showed them.
- **Exports default to `destination: "local"`**, which only makes downloadable
  files. `s3` and `googleDrive` send captured data outside Browse AI and a copy
  that reached them cannot be recalled. Use them only when the user asked for the
  data in their bucket or sheet.
- **A deleted column's formula is not kept.** Save the formula before deleting.

Every write tool takes `reason` (one sentence saying why, with no personal data or
credentials) and `model` (your exact model id, or `unknown`).

If a write tool named here is not in your tool list, the connection is read-only.
Tell the user what you would have changed and stop. Do not look for another way
to make the change.

## 1. Agree on the schema

Get the wanted output from the user before touching anything: column names,
order, and what each one means, including formats ("price as a number, no
currency sign"). Write the list down; every later check compares against it.

## 2. Read the table

```json
{
  "operation": "robot",
  "variables": { "workspaceName": "<workspace>", "robotId": "<robotId>" },
  "fields": {
    "dataTableHeaders": {
      "inputParameters": { "name": true, "label": true },
      "singleCapturedTextNames": true,
      "capturedLists": { "name": true, "capturedTextNames": true }
    },
    "dataTableColumnNames": { "tableName": true, "columnNames": true },
    "dataTablesConfiguration": { "configuration": { "tableName": true, "hiddenColumns": true } }
  }
}
```

- `dataTableHeaders` shows what the robot captures: single text captures, captured
  lists with their fields, and input parameters. Input parameters appear as
  columns under their label, such as `Origin URL`.
- `tableName` is `Main` for the robot's single captured values. A captured list
  has its own table, named after the list. Every write needs the table name.
- `hiddenColumns` lists what is already kept out of the output.

Existing formulas are read with the formula test in step 4: call
`dataTableCalculatedCells` without `formulas` and each of the table's own formula
columns comes back with its `columnName` and `formula`. Read them before writing
new ones. They often already solve the problem, and they show the conventions
this table uses.

## 3. Capture as `_field`, output as `field`

**A formula column cannot take a name that a capture already has.** If the robot
captures `price` and you add a formula column `price`, the export carries the raw
value. Names collide case-insensitively: with a capture named `SKU`, a formula
column `sku` exports blank.

So keep the two namespaces apart:

- The robot captures under a prefixed name: `_price`, `_duration`.
- The table outputs the clean name through a formula column, even when the
  formula is just the capture: `price` = `{_price}`.
- The prefixed capture is hidden.

A capture taken under the output name can never be reshaped by a formula, and
renaming a capture means a new robot version and a new extraction. When captures
are being created (see `build-robot`), prefix every field that might ever need
cleaning. Where an existing capture already holds the output name and cannot be
renamed, leave that column as the raw capture.

An export includes capture names from every version the robot has had. If an old
version captured `brand` and the table now has a formula column `brand`, the file
has two `brand` columns, and hiding `brand` hides both. Hiding cannot fix that;
only a robot whose history never held the unprefixed name can.

**A new capture or input parameter is visible by default.** After any robot
change that adds one, hide it, then read the exported header back against the
schema. The table can look right while the export has extra columns.

## 4. Test the formula on real rows

`dataTableCalculatedCells` runs the real formula evaluator on real task data and
saves nothing. Never save a formula you have not run this way.

First pick task ids to test on: query operation `robot` with fields
`{"tasks": {"items": {"id": true, "originUrl": true, "finishedAt": true}}}` and
field_arguments `{"tasks": {"pageSize": 20, "filter": {"status": "successful"}}}`.
Then run the formulas:

```json
{
  "operation": "robot",
  "variables": { "workspaceName": "<workspace>", "robotId": "<robotId>" },
  "fields": {
    "dataTableCalculatedCells": {
      "columnName": true,
      "formula": true,
      "calculatedCellResults": { "taskId": true, "result": true, "error": true, "errorType": true }
    }
  },
  "field_arguments": {
    "dataTableCalculatedCells": {
      "tableName": "Main",
      "calculatedCellInputRows": [{ "taskId": "<taskId>" }, { "taskId": "<taskId>" }],
      "formulas": ["TRIM(SUBSTITUTE({_duration}, CHAR(10), \" \"))"]
    }
  }
}
```

A good result has `error: null`. A bad one has `result: null` and an `error` such
as `Unknown function: ...` with an `errorType` such as `#ERROR!`.

- **Choose rows that differ**: one with every field present, one with the field
  missing, one from each page layout the site has, and at least one task from the
  robot's current version.
- The response contains the table's own formula columns followed by your ad-hoc
  ones. Match results by `formula`, not by position, and count the cells you got
  back.
- Ad-hoc formulas cannot reference each other. To test a formula that depends on
  a column that does not exist yet, inline it.
- `result` is always text, so the test cannot show whether the export will write
  a number or a string. The export shows that (step 6).
- A formula containing non-ASCII characters can be dropped from the test without
  an error. Write such characters as `UNICHAR(<code>)`, or verify that formula
  by exporting.
- A capture added in a newer robot version does not exist on older tasks. The
  test shows a blank there, but an export raises `Undefined reference` and the
  column is lost for those rows. Wrap references to newly added captures:
  `IFERROR({_new_field}, "")`.
- For a captured list's table, pass the list's name as `tableName`;
  `browseai_query_schema` (operation `robot`, path `dataTableCalculatedCells`)
  shows how a list row is addressed.

The formula language, its traps and worked recipes are in
[references/formulas.md](references/formulas.md). Read it before writing anything
beyond a `TRIM`.

## 5. Apply the change

`browseai_update_table_configuration` takes **one action per call**, so a schema
change is a sequence of calls.

```json
{
  "workspaceName": "<workspace>",
  "robotId": "<robotId>",
  "tableUpdateRequest": {
    "tableName": "Main",
    "action": {
      "actionType": "createNewColumn",
      "columnName": "duration",
      "formula": "TRIM(SUBSTITUTE({_duration}, CHAR(10), \" \"))"
    }
  },
  "reason": "Adds the cleaned duration column the user asked for.",
  "model": "<your model id or unknown>"
}
```

| `actionType` | Fields | Notes |
|---|---|---|
| `createNewColumn` | `columnName`, `formula` | An empty formula is rejected. For a deliberately empty column use the formula `""`. |
| `changeColumnFormula` | `columnName`, `formula` | Changes the column by name. |
| `renameColumn` | `columnName`, `newColumnName` | Afterwards re-read the formulas (step 4, no `formulas`) and check any that referenced the old name. |
| `hideColumn` / `showColumn` | `columnName` | Works on captures, input parameters and formula columns. |
| `showAllColumns` | | Clears every hidden column, including ones the user hid on purpose. |
| `deleteColumn` | `columnName` | The formula is gone. Save it first. |
| `updateSuppressErrors` | `suppressErrors` | Whether formula errors are suppressed in the output. |

- **Check every response.** A rejected change comes back as a
  `TableConfigurationError` with the reason, not as a failed call. A formula that
  references a column that does not exist is refused, so create columns in
  dependency order.
- **Order** follows the order the formula columns were created in; no action
  moves a column. To reorder, save every formula, delete the columns and create
  them again in the wanted order. That is destructive, so show the user the plan
  first.
- **Prefer hiding to deleting.** Hide a column nobody wants in the output; delete
  only what is certainly wrong.
- The formula text the server receives must have single backslashes (`\d`, not
  `\\d`). If `REGEXEXTRACT` returns `""` or `REGEXREPLACE` matches nothing while
  patterns without backslashes work, the pattern was escaped twice somewhere
  between you and the tool call.
- After the last call, read the configuration and formulas back and compare them
  with what you intended.

## 6. Export and read it back

An export is created, polled, then downloaded. It does not run the robot.

```json
{
  "workspaceName": "<workspace>",
  "robotId": "<robotId>",
  "destination": "local",
  "exportFormat": "csv",
  "taskFilter": { "status": "successful" },
  "groupByInputParameters": true,
  "reason": "Exports the table so the user can review the new columns.",
  "model": "<your model id or unknown>"
}
```

Poll with the returned id until `state` is `done`:

```json
{
  "operation": "robot",
  "variables": { "workspaceName": "<workspace>", "robotId": "<robotId>" },
  "fields": { "dataTableExportsByIds": { "id": true, "state": true, "fileUrls": true, "userFriendlyError": true } },
  "field_arguments": { "dataTableExportsByIds": { "exportIds": ["<exportId>"] } }
}
```

`state` is `inProgress`, then `done`, `failed`, `stopped` or `pendingUserReview`.
Poll every few seconds. Download each of `fileUrls` (for example with `curl -L`),
or hand the links to the user if you cannot download.

Then check the file itself, every time:

1. **Header**: count the columns and compare names and order with the schema. An
   unhidden capture or input parameter shows up here and nowhere else.
2. **Row count**: compare with the number of pages or records you expect. Count
   rows in the file; `totalRowsCount` can be larger than the file's row count.
3. **Fill rate**: for every column you touched, compare how many cells have a
   value with the previous export. A column that lost values is a regression even
   when the cell you set out to fix is now right. This is where a formula that
   silently returns `""` first shows.
4. **Values**: read a few rows against the live pages, including one you did not
   use when testing the formula.

An export made within about a minute of a table change can still use the previous
configuration. If the file does not show your change, wait and export again.

Row scoping, list tables, JSON, scheduled exports and anomaly review are in
[references/exports.md](references/exports.md). The short version: **every task
is appended, and re-running never replaces a row**, so decide which tasks an
export covers with `taskFilter` and `groupByInputParameters`.

## Do not edit the exported file

The file the user receives should be exactly what the export produced: no hand
edits, no cleanup script, no re-serialising, no added, removed, reordered or
rewritten cells. The same table then yields the same file next week and next
year, and a defect stays visible until it is really fixed. A hand fix disappears
on the next export and hides the problem. The exception is when the user
explicitly asks for a change to that specific file. Bad cell: fix the formula or
the capture. Unwanted rows: scope the export. Wrong headings or order: rename or
recreate the formula columns. Stray column: hide it. The full list is in
[references/exports.md](references/exports.md#instead-of-editing-the-file).

## What a column means

Read what a column is meant to hold before writing its formula. A description
narrows a heading; it never widens it.

- **A capture must match the output field or reformat into it.** `US$4,444.01`
  into a numeric `price` is formatting. A value that only becomes the output by
  recomputation is not: if the page publishes an annual fee, a `monthly fee`
  column stays empty. Dividing by twelve invents a number the source never
  published.
- **Do not relocate a value** into the nearest-looking column because the
  description mentions the same concept. It looks right, which is why it gets
  through.
- **Off-schema content stays out of data cells.** A closure notice, a
  "registrations open soon" banner or cookie text that was captured into a field
  is not that field's value. Suppress it in the formula.
- **A value the schema has no field for is a question for the user**, not
  something to fit in somewhere. Ask, and leave the cell alone.
