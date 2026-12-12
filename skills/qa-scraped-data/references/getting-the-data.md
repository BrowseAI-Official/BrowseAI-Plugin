# Getting the data to check

The checks run on a local file. This page covers how to get one out of Browse AI through the MCP
server without changing anything, and how to know which rows the file holds.

Tool names below are the Browse AI MCP tools. Reads go through `browseai_query`. Before the first
read of an operation, look up its fields with `browseai_query_schema` (`names: ["robot"]`,
`detailed: true`, then `path` for nested fields) and select only what you need. Workspace-scoped
operations take a `workspaceName`, which `browseai_list_workspaces` lists.

If the user already has a CSV, TSV, JSON, JSONL or XLSX file on disk, skip to
[Which rows you are looking at](#which-rows-you-are-looking-at) and ask how it was produced.

## What you are allowed to do

QA is read-only. It does not run robots, edit robots, change tables or delete anything.

The one write tool this skill uses is `browseai_create_data_table_export`, which creates export
files from data that already exists. It does not run the robot. It still needs the user's
agreement first, and it takes a `reason` (one sentence, no personal data or credentials) and a
`model` (your exact model id, or `unknown`).

Use `destination: "local"`. The `s3` and `googleDrive` destinations send captured data outside
Browse AI, and a copy that reached them cannot be recalled. Use them only if the user asked for
the data in their bucket or sheet.

If `browseai_create_data_table_export` is not in your tool list, the connection is read-only.
Read the tasks directly (below), or ask the user to export the table from the dashboard and give
you the file.

## Export the robot's table

Ask the user which run or which tasks the file should cover before exporting. Then:

```json
{
  "workspaceName": "<workspace>",
  "robotId": "<robotId>",
  "destination": "local",
  "exportFormat": "csv",
  "taskFilter": { "robotBulkRunId": "<bulkRunId>", "status": "successful" },
  "reason": "Exports the table so the extracted data can be checked, as the user asked.",
  "model": "<your model id or unknown>"
}
```

`exportFormat` is `csv` or `json`. `capturedListNames` picks which captured lists to export (all
when omitted). `taskFilter` picks the tasks and `dataFilter` keeps only rows whose columns match.

The export runs in the background. Read it back until `state` is `done`:

```json
{
  "operation": "robot",
  "variables": { "workspaceName": "<workspace>", "robotId": "<robotId>" },
  "fields": {
    "dataTableExportsByIds": {
      "id": true, "state": true, "fileUrls": true,
      "totalRowsCount": true, "userFriendlyError": true
    }
  },
  "field_arguments": { "dataTableExportsByIds": { "exportIds": ["<exportId>"] } }
}
```

`state` is `inProgress`, then `done`, `failed`, `stopped` or `pendingUserReview`. On `failed`,
read `userFriendlyError`. `pendingUserReview` means the export is waiting for a person to review
it: tell the user rather than working around it. Any state other than `done` fails check 1.

Download each of `fileUrls` into a scratch directory and run the checks on those files. If you
cannot download, give the user the links and ask for the file. A CSV export of a robot with more
than one table is a zip with one file per table: unzip it and scan each file.

Do not edit the downloaded file. Not to clean it, not to re-save it. The checks have to describe
what the export produced.

## Which rows you are looking at

A robot's table keeps every task. Running the robot again adds rows and never replaces them. So
the same file can be right or wrong depending on how it was scoped, and several checks turn on
it:

- **No filter** returns every task the robot ever ran, including test runs and tasks captured by
  earlier versions of the robot. Expect duplicates (check 7), rows nobody asked for (check 2)
  and columns from older versions (check 4).
- **`groupByInputParameters: true`** keeps the latest task per distinct set of inputs, in
  practice per URL. It still includes every input the robot ever ran on, so pages dropped from
  the job and test URLs come back, with whatever the robot version of that time captured.
- **`taskFilter`** narrows the tasks: `robotBulkRunId` for one bulk run, `taskIds` for exact
  tasks, `status`, `fromDate` and `toDate` (unix seconds), `includeRetriedTasks`, and filters
  for what triggered the task.

One bulk run, or an explicit list of task ids, with `status: "successful"`, is the scope that
guarantees one robot version and one set of columns. When the user hands you a file, ask which
of these produced it. If nobody knows, say so in the report: checks 2, 7 and 12 are then only as
good as that unknown.

## Reading tasks directly

For a handful of tasks, or to check what the file cannot show, read tasks instead of exporting.
Confirm every field name with `browseai_query_schema` first.

- **A robot's tasks**: operation `robot`, field `tasks`, with arguments such as `pageSize`,
  `pageNumber` and a `filter` (`status`, `robotBulkRunId`, `taskIds`, `fromDate`, `toDate`,
  `includeRetriedTasks`). It returns `totalCount`, `pageCount` and `items`. Useful item fields
  for QA: `id`, `status`, `failureReason`, `userFriendlyError`, `inputParameters`,
  `robotBulkRunId`, `originUrl`, `finishedAt`, `retriedByTaskId`, `retriedOriginalTaskId` and
  `totalCapturedListsItemsCount`.
- **What specific tasks captured**: operation `tasks` (by `taskIds`), fields `capturedTexts` and
  `capturedLists`. `capturedLists` is paged (`pageSize`, `after`) and returns `totalCount`,
  `hasMore`, `cursor` and `items`.
- **Bulk runs**: the robot's `bulkRuns` field lists them, and the `bulkRuns` operation reads a
  run's `status` and `tasksCount`.

What these are for:

| Question | Read |
|---|---|
| Was every requested input run, and did it succeed? (checks 12, 15) | `robot.tasks` filtered by `robotBulkRunId`: compare `totalCount` and the `status` of each item with the input list |
| Is a failed row a real miss or an attempt that was retried? (check 12) | `retriedByTaskId` on the failed task. Count the final attempt |
| Did the list come back shorter than last time? (check 12) | `totalCapturedListsItemsCount` on the latest task against the previous one |
| Which site and inputs is this file for? (check 2) | `originUrl` and `inputParameters` on the tasks |
| Is the value missing from the capture, or only from the table? ([fixing findings](fixing-findings.md)) | `capturedTexts` and `capturedLists` on one task |

Long results are shortened by the server and marked `truncated: true`. Select fewer fields or
page, and never count rows from a truncated result.
