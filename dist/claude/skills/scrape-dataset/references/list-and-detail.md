# List robot, detail robot, and the workflow between them

Read this when data lives on detail pages reached from a listing, a search
page or a sitemap. Back to [SKILL.md](../SKILL.md).

## The shape

1. **Robot A, the list robot.** Trained on the listing or search-results URL,
   with a list column holding each item's link. When the links come from a
   sitemap, robot A is a prebuilt sitemap robot and is not trained
   ([choosing-pages.md](choosing-pages.md)).
2. **Robot B, the detail robot.** Trained on one detail URL. Its table is the
   data the user actually wants.
3. **A workflow** that, when a task of A finishes, starts one task of B per
   captured row, with the link mapped into B's origin URL.

Use this shape for every listing-to-detail extraction, even where a single
robot could click through. Each detail page becomes its own task, so requests
spread across more IP addresses, one bad page fails one row instead of the
whole run, and each robot stays simple enough to retrain. A same-page list
whose cards each carry several fields is different: that is one robot with a
list.

Name the pair so the relationship is obvious, for example
`<domain> | Products List` and `<domain> | Product Details`.

## Creating the workflow

Creating a workflow starts tasks that spend credits, potentially one per
captured row on every run of A. Tell the user that and get a yes first.

Read the available sources on A with `robot.workflowOutputOptions` (`name`,
`fieldType`, `tableName`), and B's inputs from
`currentVersion.defaultInputParameters`. Then call
`browseai_create_new_workflow`:

```json
{
  "name": "Products list to product details",
  "originRobotId": "<robot A id>",
  "destinationRobotId": "<robot B id>",
  "filter": "all",
  "triggerOnAnyRowFieldChange": false,
  "mappingConfig": [
    {
      "destinationId": "originUrl",
      "destinationInputType": "input-parameter",
      "sourceType": "capture-text",
      "sourceId": "<link column name>",
      "sourceDataType": "array"
    }
  ]
}
```

- `sourceDataType` is `array` for a list column and `primitive` otherwise.
- `filter` chooses which rows start tasks: `all`, `onlyAddedData`,
  `onlyChangedData` or `onlyChangedAndAddedData`. For a recurring run that
  should only fetch new items, `onlyAddedData` saves credits.
- `triggerOnAnyRowFieldChange: true` counts a row as changed when any field
  changes, not when it only moves position.
- A `sourceId` that does not exist on A is rejected.
- **Each call creates another workflow.** Creating the same one twice starts
  every B task twice. Read `team.workflows` first.

### Cleaning a link before it reaches B

Map a formula column, not the raw capture. Add the column on A's list table
([table-columns.md](table-columns.md)), then map it with `sourceType:
"calculated-field"`, `sourceId` set to the column name and `sourceTableName`
set to the list's name. The same column can drop rows that should not be
followed, but an empty mapped value may start a B task on B's default URL
instead of skipping the row. Run one test task of A and look at the B tasks it
started before relying on blanking.

Change a workflow with `browseai_update_workflow` (a new `mappingConfig`
replaces the old one whole) and remove one with `browseai_delete_workflow`.
Read the workflow first, because the previous settings are not stored.

## How workflows run

- A workflow runs only when its origin robot runs a task and the filter
  selects rows. There is no tool that runs a workflow on its own.
- A task started with `triggerWorkflowsIfExist: false` does not cascade. Read
  a task's `triggerWorkflowsIfExist` before calling a workflow broken.
- To test robot A without starting B tasks, pass
  `triggerWorkflowsIfExist: false` to `browseai_trigger_task`. To test B, run
  it directly on one detail URL.
- **Two workflows into the same B feed it twice.** When a new A replaces an
  old one, delete the superseded workflow.
- **Never let robot A succeed with an empty link.** Check what B receives when
  the mapped value is empty: a B task on its default URL is a wasted task and a
  wrong row.

## Checking that every row reached B

After a run of A:

1. Read the A task's captured list size (`totalCapturedListsItemsCount`, or
   `capturedLists` for per-list counts).
2. Count B's tasks for that run. Tasks started by a workflow carry
   `triggeredByWorkflowId` and `workflowOriginTaskId`, but on a large list the
   B tasks are queued as a bulk run and not all of them carry that tag. Take
   `robotBulkRunId` from one tagged B task and count `robot.tasks` filtered by
   that bulk run. Counting by the workflow tag alone under-counts a long list
   and reads as dropped rows.
3. The two numbers should match, minus rows the filter excluded.

## A search with zero results

When A is a per-identifier search, an identifier the site does not sell
produces zero cards. Depending on how the robot was trained, that task either
succeeds with `failureReason: noResults` or fails and is retried. Run one
identifier you know has no results before relying on a monitor, and read how
the task ended. If it fails, leave those identifiers out of the monitor's
inputs and tell the user.

## Running it unattended

A delivery runs end to end without an agent when:

- A has a monitor (or one monitor per search URL, for rarely changing
  searches);
- the workflow carries A's links to B, firing only on the wanted rows;
- every row of A reaches B (checked as above);
- B's table is the agreed output, with a scheduled export if the user wants a
  file on a cadence (`browseai_create_scheduled_export`; see
  [exports.md](exports.md)).

Verify the first three from the workspace, with `team.workflows` and each
robot's `monitors` field, not from notes or a previous summary.

**Do not create monitors or scheduled exports until the user has approved the
first results and the schedule.** They spend credits on every run until
paused. When they are approved:

- `browseai_create_robot_monitor` for one monitor, or
  `browseai_upsert_monitors` for one monitor per input set (up to 5,000 per
  call). Adding or removing identifiers later is adding or pausing monitors.
- `recurrenceRule` is an RFC 5545 RRULE, in UTC unless a `DTSTART;TZID=` line
  precedes it. The minimum interval is `team.minRobotMonitorScheduleInterval`
  seconds.
- A new monitor queues a first run right away when credits allow. On
  `browseai_upsert_monitors`, pass `skipInitialRun: true` when a bulk run
  already produced the first extract.
- `browseai_upsert_monitors` restarts a paused monitor that has the same
  inputs, including one a person paused on purpose. Read the robot's monitors
  first.

If the unattended path cannot be wired (a workflow that would fire on unwanted
rows, a search URL that is not stable, a list step that fails when nothing is
found), say so when you hand the robot over. Do not silently leave a robot
that only an agent-run bulk run can refresh.

## The first extract

The first full extract is usually a bulk run on B with the detail URLs, or a
single run of A that cascades through the workflow. Price it, get a yes, and
follow [running-and-verifying.md](running-and-verifying.md).
