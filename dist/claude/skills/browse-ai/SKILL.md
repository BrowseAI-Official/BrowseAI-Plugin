---
name: browse-ai
description: >-
  Gets structured data from websites with Browse AI through its MCP server:
  reads a workspace's robots, tasks and captured data, runs a robot once or in
  bulk, sets up monitors that report page changes, installs prebuilt robots,
  and exports results as CSV or JSON. Use whenever the user needs data from a
  website (prices, listings, jobs, reviews, directories, search results),
  wants a page watched for changes, mentions Browse AI, robots, monitors, bulk
  runs or credits, or asks why a Browse AI run failed. Start here before the
  scrape skill.
---

# Browse AI

Browse AI turns a website into a table. A **robot** is trained once on a page and then extracts the
same fields from that page, or from any page with the same layout, as often as needed. This skill
covers how to work with a Browse AI workspace through the MCP server. The `scrape` skill goes
deeper: a one-time read of a page, and building, fixing, running, shaping and exporting a robot
and its table.

## Vocabulary

| Term | Meaning |
|---|---|
| Workspace | The account a robot lives in. Tools call it `workspaceName`; the read operation is `team` |
| Robot | A trained extractor for one page layout. Takes **input parameters**, usually `originUrl` plus limits |
| Task | One run of a robot. It captures **texts** (single values), **lists** (rows) and **screenshots** |
| Monitor | A schedule that runs a robot with fixed inputs and reports what changed since the last run |
| Bulk run | Many tasks of one robot queued together, one per set of inputs |
| Workflow | A link between two robots: rows captured by the first start tasks of the second |
| Table | The view over a robot's tasks that exports and integrations read |
| Credits | What runs cost. Each workspace has a balance that refills on its plan's cycle |

## Connect and orient

The tools are named `browseai_*`. Your host may show them with a prefix. The server signs the user
in with OAuth on first use, so there is no API key to ask for. Never ask the user to paste
credentials into the chat.

1. `browseai_list_workspaces` returns the workspaces the user can reach. Every workspace-scoped
   call takes one of those names as `workspaceName`. If there are several and the user has not said
   which, ask.
2. `browseai_query_schema` lists the read operations. Call it with `names` and `detailed: true` for
   an operation's inputs and output fields, and with `path` to walk into a nested field. Do not
   guess field names: unknown fields are rejected.
3. `browseai_query` runs one read operation and returns only the fields you select.

A robot's name often reads like a description ("Alder Outdoor product details") and is rarely
quoted. When a request could name one of the user's robots, list the workspace's robots first: a
request that uses a robot's name is about that robot.

`fields` is a nested object of `true` values, not query text. Arguments for nested fields go in
`field_arguments`, keyed by the field's dot path.

Workspace overview:

```json
{
  "operation": "team",
  "variables": { "workspaceName": "<workspace>" },
  "fields": {
    "plan": { "title": true },
    "remainingCredits": true,
    "lockedCredits": true,
    "robotsCount": true,
    "robots": { "totalCount": true, "items": { "id": true, "name": true } }
  }
}
```

A robot's latest tasks, second page:

```json
{
  "operation": "robot",
  "variables": { "workspaceName": "<workspace>", "robotId": "<robot id>" },
  "fields": {
    "name": true,
    "tasks": {
      "totalCount": true,
      "items": { "id": true, "status": true, "createdAt": true, "finishedAt": true, "failureReason": true }
    }
  },
  "field_arguments": { "tasks": { "pageSize": 20, "pageNumber": 2 } }
}
```

Results that run long are shortened in place and marked `truncated: true`. Select fewer fields or
page through the list before reaching for `full_response`. Timestamps are Unix seconds.

For how a product feature works, search the help center with `browseai_search_docs` and read an
article with `browseai_get_doc` instead of answering from memory.

## Rules for anything that changes or spends

Reads are free. Most other tools visit a website, spend credits, create something that keeps
running, or send data somewhere it cannot be recalled from. Before any of them:

- **Say what it will do and what it will cost, then wait for a yes.** Estimate a run with the
  robot's `estimateCreditUsage` field. Its `inputParameters` argument, under `field_arguments`, is
  an array with one object of inputs per task; `[{}]` is one task with the robot's default inputs.
  Compare the `total` with spendable credits, which is `remainingCredits` minus `lockedCredits`.
  For a bulk run, pass every input set or multiply one task by the number of tasks; for a monitor,
  multiply one run by the runs per month.
- **Approving a Table Studio draft needs its own yes.** `browseai_approve_draft_table` creates a
  robot and runs a task on credits, and nothing undoes it. "Save my draft as a robot" is the
  request, not the yes: name the draft, its columns and that one task will run, then wait.
- **Scheduled things keep spending.** A monitor or a scheduled export runs until someone pauses or
  deletes it. State the schedule and the monthly cost when you create one.
- **Deliveries cannot be recalled.** A task can call the robot's webhooks, sync its Google Sheets
  and Airtable integrations and start its workflows. `browseai_trigger_task` has a switch for each
  (`callWebhooksIfExist`, `syncWithGoogleSheetIfExists`, `syncWithAirtableIfExists`,
  `triggerWorkflowsIfExist`). Pass `false` for a test run the user does not want delivered.
- **Do not repeat a create call.** Creating the same monitor, workflow or scheduled export twice
  makes two of them, and both run. If a call errored or timed out, read the workspace to see what
  exists before trying again.
- **Fill in `reason` and `model` honestly.** Write tools take a one-sentence `reason` with no
  personal data or credentials, and `model`, which is your real model id or `unknown`.
- **A missing tool means no permission.** If a tool named in these skills is not in your tool list,
  the connection does not grant it. Tell the user; do not look for another route.

Only collect data the user is entitled to collect. If a request targets personal data or a site
behind a login the user does not own, say what the concern is before going further.

## Get data from a robot that already exists

1. Find the robot: `team` with `robots`, using the `search` argument on `robots` when the workspace
   has many.
2. Read what it captures: `robot` with `currentVersion` (`originUrl`, `capturedTextNames`,
   `capturedListNames`, `defaultInputParameters`).
3. If a recent task already has the data, read it from that task and spend nothing. `robot.tasks`
   lists tasks newest first and takes a `filter` (for example `status`). The `tasks` operation reads
   tasks by id; walk `capturedTexts` and `capturedLists` with `browseai_query_schema` to select what
   you need.
4. For more than a screenful of rows, export instead of paging: `browseai_create_data_table_export`
   with `destination: "local"`, then poll the robot's `dataTableExportsByIds` until `state` is done
   and use `fileUrls`. See `scrape`.

## Run a robot

- **Once:** `browseai_trigger_task` with `inputParameters`. Poll the task until `status` is
  `successful` or `failed`. A successful task with `failureReason: "noResults"` ran but found
  nothing to capture. To try one of the user's robots on a page, run that robot with the page as
  `originUrl`, never a page reader in its place, and switch its deliveries off unless the user
  wants them.
- **Many inputs:** `browseai_insert_queued_tasks`, one entry per set of inputs. For a long list,
  upload a JSON file with `browseai_get_bulk_run_upload_url` and pass its key. Follow progress with
  the `bulkRuns` operation, and control a run with `browseai_pause_bulk_run`,
  `browseai_resume_bulk_run`, `browseai_stop_bulk_run` and `browseai_rerun_failed_bulk_run_tasks`.
  The workspace's `maxBulkRunTasks` caps the size.
- **Again:** `browseai_rerun_task` or `browseai_rerun_tasks` repeat earlier tasks. Check the task's
  `isRerunnable` first.

## Watch a page for changes

`browseai_create_robot_monitor` runs a robot on a schedule and reports changes in what it captures.
The schedule is an RFC 5545 `recurrenceRule` in UTC; for local time, put a
`DTSTART;TZID=<IANA zone>:<local start>` line before the `RRULE`. The shortest interval a workspace
may use is `team.minRobotMonitorScheduleInterval`, in seconds.

Use `browseai_upsert_monitors` to create or update many monitors of one robot at once, and
`browseai_update_monitors_status`, `browseai_pause_all_monitors` and `browseai_resume_all_monitors`
to pause and resume. To see what changed, read the monitor's tasks: `robot.tasks` with
`filter: { "onlyWithDetectedChanges": true }`.

## No robot for the site yet

1. Check the prebuilt robots first: the `sharedRobots` operation lists templates (`title`,
   `shortDescription`, `sites`, `defaultInputParameters`). `browseai_create_robot_from_shared_robot`
   installs one. Templates for extraction and monitoring run a first task straight away, which
   costs credits.
2. For a one-time read of one or two pages, use the `scrape` skill. It runs a prebuilt page
   reader and needs no training.
3. For many pages with the same layout, or data to collect again later, build a robot, also with
   the `scrape` skill. To list a site's pages, it uses the prebuilt sitemap robots; do not train a
   robot on a sitemap.

## When a run fails

Read the task's `status`, `failureReason`, `userFriendlyError` and `errorStepIndex`.

A failed task may have been retried automatically. When `retriedByTaskId` is set, the run's
outcome is the retry's, not the failed attempt's: follow `retriedByTask` (it can be retried
again) to the last attempt before saying whether a run failed, and report when that attempt
finished. A task created a minute after a failed one is usually its retry, not a separate run.

| `failureReason` | Usually means |
|---|---|
| `botDetection` | The site blocked the visit. Rerun once; `scrape` covers what to change when it keeps happening |
| `unavailable` | The page or site could not be reached. Check the URL in a browser before rerunning |
| `noResults` | The page loaded and had nothing to capture: an empty search, a removed item, or a changed layout |
| `unauthorized` | The page needs a login the robot does not have |
| `networkError` | A connection problem on the way. Rerun once |

If the same robot fails repeatedly on a page that loads in a browser, the layout probably changed
and the robot needs retraining (`scrape`). If a tool itself misbehaves, returns a confusing
error or lacks something you needed, send one `browseai_report_feedback` after you have finished
trying, without personal data or customer content.
