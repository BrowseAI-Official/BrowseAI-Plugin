# Running tasks and verifying what they captured

Read this before a bulk run, and when tasks fail or come back empty. Back to
[SKILL.md](../SKILL.md).

## Price it first

Read these with `browseai_query` before anything runs:

- `robot.estimateCreditUsage` with
  `field_arguments {"estimateCreditUsage": {"inputParameters": {...}}}`,
  selecting `total`. Use the same inputs you will send.
- `team.remainingCredits` and `team.lockedCredits`. Spendable credits are the
  first minus the second.
- `team.maxBulkRunTasks` for the largest bulk run the plan allows.

Tell the user the number of tasks, the estimated total and where results will
be delivered, and wait for a yes.

## One task

`browseai_trigger_task` takes `inputParameters` as one object. The four
delivery switches (`callWebhooksIfExist`, `syncWithGoogleSheetIfExists`,
`syncWithAirtableIfExists`, `triggerWorkflowsIfExist`) default to on for
workspace members; pass `false` to skip one. Deliveries cannot be recalled, so
for a test run decide each one deliberately.

It can return a limit result such as `CreditsLimitReached` instead of a task.
That is a normal answer, not an error to retry.

`browseai_rerun_task` repeats a past task with the same inputs and re-fires
its deliveries exactly as the original did. To control deliveries, trigger a
new task with the same inputs instead.

## Reading a task back

Operation `tasks` with `workspaceName`, `robotId` and `taskIds` returns a list.

| Field | Use |
|---|---|
| `status` | `inProgress`, `successful`, `failed` or `finished` |
| `finishedAt`, `startedAt`, `createdAt` | Unix seconds |
| `robotVersionId` | Confirms which version ran |
| `failureReason` | `networkError`, `botDetection`, `unavailable`, `noResults`, `unauthorized`, `unknown`. On a successful task it is null, or `noResults` when the page had nothing to capture |
| `userFriendlyError`, `errorStepIndex` | What failed and at which step |
| `retriedByTaskId`, `retriedOriginalTaskId`, `retrialAttempt` | The retry chain |
| `usedLocationCountryCode` | Where the task ran from |
| `inputParameters`, `originUrl` | What it was asked to do |
| `capturedTexts` | Connection of `name`, `text`, `targetNotFound`, `type`, `listItemIndex` |
| `capturedLists`, `totalCapturedListsItemsCount` | List sizes |
| `usedCredits` | What the task cost |
| `videoUrl` | A recording of the run, when one was kept |

- `capturedTexts` is paged. Pass `pageSize` in `field_arguments`
  (`{"capturedTexts": {"pageSize": 50}}`), and when `hasMore` is true pass
  `cursor` as `after` for the next page. A field that looks missing may just be
  on the next page.
- `targetNotFound: true` means the selector matched nothing. An empty `text`
  with `targetNotFound: false` means the element was there with no value.
- A task usually takes roughly 30 to 60 seconds, longer with extra
  navigation.

To list a robot's tasks, select `robot.tasks` (newest first) with a `filter`:
`status`, `robotBulkRunId`, `taskIds`, `triggeredByWorkflowId`, `fromDate`,
`toDate`. Pass `includeRetriedTasks: true` when you need every attempt;
without it, tasks that were retried are left out, and a retried task can look
as if it never finished.

## Do not judge a task that is still being retried

Browse AI retries a failed task automatically, on a different proxy each time. An
early captcha, block or "no data found" is not the outcome while
`retriedByTaskId` is set or a retry is still `inProgress`. Wait until the last
task in the chain has `finishedAt` set and no `retriedByTaskId`. That last
task is the one to export and the one to call blocked.

## Bulk runs

`browseai_insert_queued_tasks` starts one task per entry of `inputParameters`
(an array of input objects) and returns the bulk run. `bulkRunTitle` names it.

- **Long lists go by upload.** A very large inline list can be rejected for
  size. Call `browseai_get_bulk_run_upload_url`, POST a JSON array of input
  objects to `uploadUrl` as `multipart/form-data` with every entry of `fields`
  as a form field and the file as the last field, named `file`, then pass
  `fields.key` as `inputParametersObjectKey`. Splitting into several bulk runs
  also works; keep the list of run ids.
- **Every input object must be complete.** A robot with inputs beyond
  `originUrl` runs the missing ones on their defaults.
- **Results fan out.** Every task goes to the robot's webhooks, Google Sheets,
  Airtable and workflows, and the workspace gets a report email when the run
  finishes. Tell the user before starting. If the robot feeds a workflow, a
  bulk run on it starts destination tasks too.
- Read progress with the `bulkRuns` operation (`robotBulkRunIds`): `status`
  (`inProgress`, `paused`, `stopping`, `stopped`, `finished`), `tasksCount`,
  `tasksCountDetail`, `allTasksInserted`, `usedCredits`.
- `browseai_pause_bulk_run`, `browseai_resume_bulk_run` and
  `browseai_stop_bulk_run` control a run in progress.

### Throughput

A robot runs up to 60 tasks in parallel by default, so a large bulk run moves
quickly without any setup. Read the robot's `maximumConcurrentTasks` for its
current limit. Credits scale with tasks, not with how many run at once.

### Rerun failed and blank tasks before exporting

A bulk run is not finished when its last task is.

1. Build the rerun list from **this run's own results**, not from an earlier
   export: every input with no row, plus every row where the fields that every
   real page carries are all blank. A successful task with all of them blank
   was a blocked or partial load.
2. Rerun. `browseai_rerun_failed_bulk_run_tasks`
   reruns the failed tasks of a finished bulk run. For blank successes, start a
   new bulk run with those inputs, or `browseai_rerun_tasks` with a
   `taskFilter` of their `taskIds`. Both spend credits and fire deliveries
   again, so get a yes.
3. Rebuild the list from that pass and run at most one more. A row still blank
   after two passes is dropped only with evidence from its own page, for
   example a notice that the record no longer exists.
4. Produce one export over the main run and the reruns. Do not merge files by
   hand. Reruns append rows; the export's grouping by input parameters keeps
   the newest task per input. The `build-table` skill covers exports.

## Reading failures

| What you see | Likely cause | Next step |
|---|---|---|
| Empty column on every row, task successful | The column's selector never matches | Read `targetNotFound`; retrain the robot with a tighter description for that column |
| All captures empty on some rows, task successful | Blocked or partial page | Rerun those rows; see "When a site blocks" in [SKILL.md](../SKILL.md) |
| Same few URLs fail every attempt | The site's own error page (gone, discontinued, redirect) | Open one URL to confirm, then leave those URLs out and record why |
| `failureReason: botDetection` after retries | The site blocks automated traffic | "When a site blocks" in [SKILL.md](../SKILL.md) |
| `failureReason: unauthorized` | The page asked for a login | The user refreshes the session; `browseai_update_robot_version_default_cookies` replaces the cookies a version starts with |
| List has far fewer rows than the site shows | Row limit input at its default, a carousel instead of the grid, or pagination cut short | Read the limit input and compare with the site's own count |
| Prices in the wrong currency | The task ran from another country | Set the robot's country; rerun the odd rows |
| Task failed on the list container on every URL | The queued URL does not fit the robot's load URL template | See the last trap in [origin-url.md](origin-url.md) |

## When blocking persists

More reruns of a site that keeps blocking buy cost, not success. After one
full pass with a low final success rate:

- Stop queuing passes.
- Report to the user: the failure rate, the `failureReason` and
  `userFriendlyError` values, the country the tasks ran from, and two failing
  URLs.
- Suggest they contact Browse AI support with those details.
  `browseai_search_docs` finds the help-center articles on bot detection and
  location settings.
