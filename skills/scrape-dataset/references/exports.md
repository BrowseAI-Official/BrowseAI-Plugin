# Exporting a robot's table

How to choose which rows an export covers, export a captured list, read the
result, and set up a recurring export. The basic create, poll and download flow
is in the skill; this file is the detail.

## Contents

- [Which rows an export contains](#which-rows-an-export-contains)
- [Leaving rows out](#leaving-rows-out)
- [Instead of editing the file](#instead-of-editing-the-file)
- [Options of `browseai_create_data_table_export`](#options-of-browseai_create_data_table_export)
- [Captured lists](#captured-lists)
- [Reading the result](#reading-the-result)
- [Scheduled exports](#scheduled-exports)

## Which rows an export contains

**Every task is appended. Running a robot again never replaces a row.** A table
that has been extracted three times holds three generations of every page, plus
any test runs. An export with no filter returns all of it.

Two controls decide what comes back:

- **`groupByInputParameters: true`** keeps only the latest task for each distinct
  set of inputs (in practice, per URL). Good for "the current state of every page
  this robot has ever run on".
- **`taskFilter`** narrows the tasks considered.

| `taskFilter` field | Use |
|---|---|
| `taskIds` | Exactly these tasks. The most precise scope |
| `robotBulkRunId` | The tasks of one bulk run |
| `status` | `successful`, `failed`, `finished` or `inProgress` |
| `fromDate`, `toDate` | A time window, as unix timestamps in seconds (numbers, not ISO strings) |
| `includeRetriedTasks` | Whether retried tasks are included |
| `triggeredByRobotMonitor`, `triggeredByRobotMonitorId`, `triggeredByWorkflow`, `triggeredByWorkflowId`, `triggeredByUser`, `triggeredByAPI` | Scope by what started the task |
| `onlyWithDetectedChanges` | Only tasks with detected changes |
| `inputParameters` | Tasks run with these inputs |

Choosing a scope:

- **To hand over one run**, scope by `robotBulkRunId` or by the run's `taskIds`,
  with `status: "successful"`. Task ids guarantee one robot version and therefore
  one set of columns.
- **Grouping alone brings back every URL the robot ever ran on**, including pages
  that have since been removed from the job and test URLs, with whatever values
  the robot version of that time produced. Combine it with a filter unless that
  is what the user wants.
- **To reproduce an earlier file**, export with `groupByInputParameters: false`
  and that file's own task filter. Grouped, a URL whose newest task falls outside
  the filter drops out of the file.

List a robot's bulk runs and tasks with `browseai_query` (operation `robot`,
fields `bulkRuns` and `tasks`; `browseai_query_schema` shows their arguments).

## Leaving rows out

To leave rows out, filter the tasks you export. Do not delete data and do not
edit the file.

- `dataFilter` keeps rows whose columns match: each entry is `columnName`,
  `filterType` (`exist`, `doesNotExist`, `regex`, `isExactly`) and `value`. A JSON
  export ignores `dataFilter`, so for JSON scope by task ids.
- Anything that needs judgement ("this URL is a listing page, not a product") is
  not expressible as a filter. Decide per URL and pass the `taskIds` you keep.
- **A wrongly excluded row is invisible**, because nothing downstream will notice
  it is missing. For each URL you drop, open the live page and note the reason.
  Decide per URL, not per URL pattern. Do not reuse an old exclusion list without
  re-checking it. When a page is ambiguous, keep the row and tell the user.
- Tell the user which rows were left out and why, alongside the file.

## Instead of editing the file

The exported file is handed over as produced. Each tempting edit has a table-side
equivalent that survives the next export:

| Tempting edit | Do this instead |
|---|---|
| Delete or reword a bad cell | Fix the formula, or the capture ([table-studio.md](table-studio.md)) |
| Drop rows | Scope the export with `taskFilter` |
| Rename or reorder headings | Rename or recreate the formula columns |
| Strip a stray column | Hide it |
| Reformat a number, date or line break | A formula on the `_`-prefixed capture |
| Merge two files | Export once with the full set of task ids |

## Options of `browseai_create_data_table_export`

| Argument | Notes |
|---|---|
| `workspaceName`, `robotId` | Required |
| `destination` | `local`, `s3` or `googleDrive`. Use `local` unless the user asked for the other. `googleDrive` always writes CSV to the sheet of the robot's Google Drive integration; `s3` copies to the bucket of the robot's S3 integration |
| `exportFormat` | `csv` or `json`, one per call. For both formats, make two exports |
| `capturedListNames` | Which captured lists to export. All when omitted |
| `taskFilter`, `dataFilter`, `groupByInputParameters` | See above |
| `suppressErrors` | Whether formula errors are suppressed in the file |
| `reason`, `model` | Required on every write tool |

## Captured lists

A robot that captures a list (search results, a product grid, table rows) has a
table per list as well as `Main`.

- To export a list's table, pass `capturedListNames: ["<list name>"]`. Without
  it, a JSON export is the `Main` table with the list nested inside each row, and
  a CSV export of a robot with several tables is a zip with one file per table.
- Table changes for the list use the list's name as `tableName` in
  `browseai_update_table_configuration`.
- List names are in `dataTableHeaders.capturedLists[].name`.

## Reading the result

Poll `dataTableExportsByIds` (see the skill) until `state` leaves `inProgress`.

| `state` | Meaning |
|---|---|
| `done` | Files are ready in `fileUrls` |
| `failed` | Read `userFriendlyError` |
| `stopped` | The export was stopped |
| `pendingUserReview` | The data looked wrong and the export is waiting for a person. See [scheduled exports](#scheduled-exports) |

- If `state` is `done` and `fileUrls` is still empty, read it again after a few
  seconds.
- `totalRowsCount` and `rowsCountPerTab` show the export is alive and roughly how
  big it is. They can count more than the rows in the file, so check row and URL
  counts on the downloaded file.
- **Column order in the file**: input parameters first (`Origin URL`), then
  `Extract Date`, `Status`, the captures, then formula columns in their own
  order. So `Origin URL` leads the file once it is shown with `showColumn`.
- A file exported within about a minute of a table change can reflect the
  previous configuration. Export again if your change is missing.
- To confirm what an export actually ran with, select `params` on the export.

## Scheduled exports

A scheduled export runs on a recurrence rule and exports what the robot captured
since the previous run. It keeps running until paused or deleted, so set one up
only when the user asked for a recurring file, and after the table has been
checked with a one-off export.

`browseai_create_scheduled_export` takes `workspaceName`, `robotId`, `name`,
`recurrenceRule`, `destination`, and optionally `exportFormat`,
`requestedCapturedListNames`, `taskFilter`, `dataFilter`,
`groupByInputParameters`, `suppressErrors`, `destinationId` and
`onAnomalyAction`.

- `recurrenceRule` is an RFC 5545 rule, in UTC by default, at most every 6 hours.
  For local time put a `DTSTART;TZID=<IANA zone>:<local start>` line before the
  `RRULE` line, for example `DTSTART;TZID=America/New_York:20260105T090000` then
  `RRULE:FREQ=DAILY;BYHOUR=9;BYMINUTE=0`.
- `destination` `s3` or `googleDrive` sends captured data outside Browse AI on
  every run and nothing sent can be recalled. Confirm the destination with the
  user. `destinationId` picks one integration when the robot has several.
- `onAnomalyAction` decides what a run does when the data looks wrong:
  `proceed`, `warningOnAnomaly`, or `pauseOnAnomaly` (wait for a person).
- **Calling it twice creates two schedules.** Read the robot's
  `dataTableScheduledExports` first (fields `id`, `name`, `recurrenceRule`,
  `destination`, `exportFormat`, `pausedAt`, `nextRecurrenceAt`) and change an
  existing one with `browseai_update_scheduled_export` instead of adding another.
- `browseai_control_scheduled_export` pauses, resumes or deletes one (`action`:
  `pause`, `resume`, `delete`). Runs skipped while paused never happen. A deleted
  schedule cannot be restored.

**Anomaly review.** An export in state `pendingUserReview` stopped because its
data looked wrong. `browseai_review_data_table_export_anomalies` with `decision`
`approved` sends it to its destination and makes its data the baseline later runs
are compared with; `rejected` stops it. The decision cannot be changed. This is
the human check on bad data: show the user what was flagged and approve only when
they have looked and agreed. Never approve on your own judgement.
