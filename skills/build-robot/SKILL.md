---
name: build-robot
description: >-
  Builds, fixes and runs Browse AI robots through the Browse AI MCP server.
  Covers choosing the right origin URL, training a robot with Table Studio
  drafts, pairing a list robot with a detail robot through a workflow,
  retraining an existing robot, testing a task and reading back what it
  captured, running bulk runs, and handling pages that block or
  return errors. Use when asked to scrape or extract data from a website with
  Browse AI, create a new robot, add or repair a captured field, make a robot
  follow links from a listing to detail pages, re-extract a site, or work out
  why a robot's tasks fail or come back empty.
---

# Building and fixing a Browse AI robot

A robot is a saved recipe that loads a page and captures values from it. Each
run of a robot is a task. This skill is the order of operations and the
judgement calls. Tool parameters are in each tool's own schema, and read
operations are discovered with `browseai_query_schema`.

Related skills, by name: `browse-ai` for connecting, workspaces and
`browseai_query` basics; `build-table` for shaping a robot's table (columns,
formulas, exports); `qa-data` for checking extracted data before anyone relies
on it.

## Ground rules

1. **Ask before anything that costs or sends.** Training a draft, previewing
   it, approving it, running a task, a bulk run, a monitor and a workflow all
   visit the target website and use credits or the workspace's AI allowance.
   Tasks also deliver to the robot's webhooks, Google Sheets, Airtable and
   workflows. Before each of these, tell the user what will run, roughly what
   it costs and where results go, and wait for a yes. For task runs, read the
   robot's `estimateCreditUsage` field (argument `inputParameters`, returns
   `total`) with the same inputs you are about to send, and compare it with
   `team.remainingCredits`.
2. **Every write tool takes `reason` and `model`.** `reason` is one sentence
   on why, with no personal data or credentials. `model` is your real model id,
   or `unknown`.
3. **If a write tool named here is not in your tool list, the connection is
   read-only.** Tell the user. Do not look for another way to make the change.
4. **Nothing here can be deleted afterwards.** No MCP tool deletes a robot or a
   draft, and approving a draft cannot be undone. Do not create speculative
   drafts or robots. Check `team.robots` for an existing robot on the same site
   before building a new one.
5. **Do not guess field names.** `browseai_query` rejects unknown fields. List
   them with `browseai_query_schema` (`names`, `detailed: true`, then `path` to
   walk into a nested field).
6. **Judge a robot by what it captured, never by task status alone.** A task
   can succeed with empty cells.

## Before building: is a robot already there?

- **An existing robot in the workspace.** `browseai_query` operation `team`,
  field `robots` (it takes `search`). Fix or reuse it instead of adding a copy.
- **A prebuilt robot.** Operation `sharedRobots` lists templates for popular
  sites (`title`, `shortDescription`, `sites`, `defaultInputParameters`,
  `available`). Install one with `browseai_create_robot_from_shared_robot`. It
  runs a first task right away, and a monitor template also starts a schedule,
  so get the user's yes first.

## Step 1: decide what to extract

Read [references/what-to-extract.md](references/what-to-extract.md) before
promising a field. In short: robots are good at values that are structured on
the page; free-text values are worth capturing only when a stable anchor
exists; text inside PDF and Word files is not captured; one or two steps
deeper on the same site is usually fine, hopping to an unrelated website
usually is not.

Write down the agreed fields and the agreed inputs (search terms, categories,
SKUs) before building, and tick each input off when the robot covers it. A
sample takes fewer rows per input, never fewer inputs.

## Step 2: pick the origin URL

This is the most expensive decision. A robot trained on the wrong page wastes
every credit that follows. Decide which detail pages are actually needed, then
pick the cheapest way to reach only those:

1. **A sitemap whose URLs can be filtered** to the wanted pages. One task
   lists them all.
2. **One search-results URL per identifier** the user already has (SKU, part
   number, EAN), when the site puts the query in the URL.
3. **A listing or category page**, only when that listing is the wanted set.

Do not scrape a superset to filter it afterwards. Details, sizing and traps:
[references/origin-url.md](references/origin-url.md).

## Step 3: list pages and detail pages are two robots

Extract listing pages with one robot and detail pages with another, joined by
a workflow that feeds each captured link to the detail robot. It splits the
work, spreads requests across more IP addresses, and keeps each robot simple
enough to retrain. A tab or query on the same page is the exception: that is
one robot.

Wiring, testing without cascading, and running on a schedule:
[references/list-and-detail.md](references/list-and-detail.md).

## Step 4: build it with a Table Studio draft

For a new robot, train it with a draft instead of writing steps. The AI loads
the page, proposes columns and generates the steps; you correct the columns.

1. `browseai_create_draft_table` with `request.originUrl` (only the first URL
   is used). Set `request.preferredLocationCountryCode` to the site's market,
   as the three-letter `code` from the `proxyLocationCountries` operation. Use
   `request.instructions` to say what to capture or how to reach it. It can
   return `MaxRobotsLimitReached`, `MaxSitesLimitReached`,
   `CreditsLimitReached` or `TrainingDisabled`; relay these to the user.
2. Poll `team.draftTables(draftTableId).draftMetadata` until the preview
   settles. Approvable states are `done` and `incomplete` (some columns came
   back empty) once the draft is synced. Stop on `failed` or `missingData`.
3. Fix columns with `browseai_update_draft_table_columns`. The column
   `description` is the prompt for that field, and tightening it is the main
   tuning loop.
4. `browseai_submit_draft_table_preview_request` to see the effect. Always
   preview after a column edit and before approving.
5. `browseai_apply_draft_table_name`, then `browseai_approve_draft_table`.
   Approval creates the robot and runs one task immediately on credits.
6. Read that first task (Step 6) before running anything else.

Statuses, the column request shape, retraining an existing robot, what the
to check in every preview and what to do when the preview fails:
[references/table-studio.md](references/table-studio.md).

Sites that need a typed login, a form or a search box may not be trainable
this way. If the preview reports a login wall or cannot reach the data after
you have tried instructions and a results URL, tell the user the robot needs
to be recorded in the Browse AI dashboard.

## Step 5: fixing an existing robot

First ask which kind of fix it is:

- **The value is captured but looks wrong** (format, extra text, wrong
  heading). That is usually a table formula. Use the `build-table` skill, no
  re-extraction needed.
- **The robot can be retrained.** Read the robot's `retraining` field; it says
  which training systems can retrain it and why others cannot. Retrain with
  `browseai_create_draft_table` and `request.robotId`.
- **The value is not captured and retraining cannot reach it** (a value the
  page only holds inside a script, a second tab, a control the trainer does
  not operate). Tell the user what is missing and why. The robot needs to be
  recorded again in the Browse AI dashboard, or raised with Browse AI support.

Approving a retrain draft gives the robot a new version that its tasks,
monitors and bulk runs use from then on. For a robot someone already relies
on, say so before approving, and test one task straight after.

### Name every new capture with a leading underscore

Capture `_price` and deliver `price` from a table formula column. A formula
column cannot take a name a capture already holds, so capturing straight into
the final name turns a later rounding or relabel into a retrain plus a full
re-extraction. The `build-table` skill covers the delivered column and hiding
the raw one.

## Step 6: test one page before running the set

Always. One task catches a wrong selector before it becomes hundreds of wrong
rows.

1. `browseai_trigger_task` with `inputParameters` as one object, for example
   `{"originUrl": "https://..."}`. Each delivery has a switch
   (`callWebhooksIfExist`, `syncWithGoogleSheetIfExists`,
   `syncWithAirtableIfExists`, `triggerWorkflowsIfExist`). Pass `false` for the
   ones a test run should not fire, especially workflows on a list robot.
2. Read it back with the `tasks` operation (`workspaceName`, `robotId`,
   `taskIds`). Useful fields: `status`, `finishedAt`, `robotVersionId`,
   `failureReason`, `userFriendlyError`, `errorStepIndex`, `retriedByTaskId`,
   `usedLocationCountryCode`, and `capturedTexts` with items `name`, `text`,
   `targetNotFound`. Pass a `pageSize` for `capturedTexts` through
   `field_arguments`, or a short first page reads as missing fields.
3. `targetNotFound: true` means the selector found nothing. `false` with an
   empty `text` means the page had no value. Check it first for every empty
   cell.
4. After a retrain, confirm `robotVersionId` is the robot's new
   `currentVersion.id`.
5. Do not judge a task that is still being retried. Wait until `finishedAt` is
   set and `retriedByTaskId` is null. An early captcha or block is not the
   outcome if a retry is still running.
6. Verify on one page of each template the site uses, not one page. Sites
   that look uniform often are not, and the failure shows only as empty cells.
   Count a version as working only on a page that really publishes the value.

Reading results in bulk, statuses, retries and what the failure reasons mean:
[references/running-and-verifying.md](references/running-and-verifying.md).

## Step 7: run the set

- **Size and price it first.** Multiply `estimateCreditUsage.total` by the
  number of inputs, check `team.remainingCredits` and `team.maxBulkRunTasks`,
  and get the user's yes on the total.
- `browseai_insert_queued_tasks` starts a bulk run with one task per entry in
  `inputParameters`. For a long list, upload a JSON file with
  `browseai_get_bulk_run_upload_url` and pass its `fields.key` as
  `inputParametersObjectKey`.
- A bulk run delivers every task to the robot's integrations and workflows and
  emails a report when it finishes. None of that can be recalled.
- A robot with inputs beyond `originUrl` needs the full input object for every
  task. Read `currentVersion.defaultInputParameters` first, including any list
  limit input: left at its default, a long listing returns only the default
  number of rows.
- **A bulk run is not finished when its last task is.** Before exporting, list
  the inputs with no row and the rows where every always-present field is
  blank, and rerun those (`browseai_rerun_failed_bulk_run_tasks` for failed
  tasks, a new bulk run for blank successes). Run at most two passes; a row
  still blank after that needs evidence from its own page before it is
  dropped.
- Reruns append rows; they do not replace them. Export once over the main run
  and the reruns. The `build-table` skill covers how the newest task per input
  is selected.

Throughput, concurrency and the full rerun loop:
[references/running-and-verifying.md](references/running-and-verifying.md).

## When a site blocks

- Wait out the automatic retries before concluding anything. Browse AI retries
  a failed task automatically, on a different proxy each time.
- Set the robot's country to the site's market with
  `browseai_update_robot_preferred_location_country_code`.
- A site that refuses a plain HTTP request from your own environment may still
  work for a robot, which drives a real browser through proxies. Judge
  reachability from a task, not from `curl`.
- Check the page, not the task record: a wrong-country page shows in the
  currency and delivery location of what was captured.
- If tasks still fail after these, stop queuing passes. Report the failure
  rate, the `failureReason` values and two failing URLs to the user, and
  suggest contacting Browse AI support. More retries buy cost, not success.

## Running unattended

A delivery runs without an agent only when all of these hold: a monitor on the
list robot, a workflow from the list robot to the detail robot, and every list
row reaching the detail robot. Verify them from the workspace
(`team.workflows`, each robot's `monitors`), never from memory or notes.

Create monitors (`browseai_create_robot_monitor`, or `browseai_upsert_monitors`
for one per input set) only after the user has approved the first results and
the schedule, because every run spends credits until the monitor is paused.
Use `skipInitialRun: true` on `browseai_upsert_monitors` when a bulk run
already produced the first extract.

## Notifications while building

Training runs and first tasks can email workspace members who are notified
about new robots. The MCP can change notifications only for the user it acts
for (`userId` is `myUser.id`): `browseai_update_new_robot_notification` for
robots created from now on, `browseai_change_robot_notification_settings` for
one robot. Offer to turn them off while building, and turn them back on when
the build is approved. Nothing restores them automatically.

## Do not

- Do not add fields nobody asked for. Every extra capture is extra surface to
  break and to check.
- Do not create monitors, scheduled exports or duplicate workflows without an
  explicit yes; calling a create tool twice creates two.
- Do not report a tool gap by working around it. Use `browseai_report_feedback`
  and tell the user what could not be done.
