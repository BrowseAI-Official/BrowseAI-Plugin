# Table Studio drafts: training a robot with AI

Read this before building a new robot or retraining one. Back to
[SKILL.md](../SKILL.md).

A draft table is the editable design of a robot. An AI training session loads
the origin URL, proposes columns, generates the capture steps and previews
rows. You correct the columns and approve. Approving a new draft creates the
robot; approving a retrain draft gives its robot a new version.

No robot exists and nothing runs on a schedule until the draft is approved.

## What it suits

It suits data that is visible on one public URL: JavaScript-rendered pages,
page-level fields, repeated cards as a list, paginated or infinitely scrolling
listings, and search-results URLs that carry the query.

Expect trouble with:

| Situation | What to do |
|---|---|
| The data sits behind a typed login | The preview reports a login wall. Tell the user the robot needs recording in the dashboard with their session |
| The data needs typing into a search box or a form | Use the results URL as the origin instead. If no such URL exists, try `instructions`, then fall back to recording in the dashboard |
| The value is on a detail page reached from a list | Two robots and a workflow. See [list-and-detail.md](list-and-detail.md) |
| The value is inside a PDF | Not captured. See [what-to-extract.md](what-to-extract.md) |
| The value is only in embedded JSON or a `<script>` blob | The trainer reads the rendered page, so it is not captured. Ask for the same value where the page displays it, or tell the user it is out of reach. For a one-time read of such a value, the `scrape` skill returns the page's raw HTML |
| Lists nested inside lists | One level of list per robot. Split the inner list into its own robot |

## The flow

Every step below that visits the website uses the workspace's AI allowance or,
past it, reserves credits. Get the user's yes before step 1 and again before
step 6.

```
1. browseai_create_draft_table
     request.originUrl                     [url]   only the first is used
     request.preferredLocationCountryCode  three-letter code, e.g. USA, DEU
     request.instructions                  what to capture or how to reach it
     request.robotPurpose                  extract | monitor | ...
     request.disableColumnSuggestion       true when you will define columns yourself
   Returns the draft id, or MaxRobotsLimitReached, MaxSitesLimitReached,
   CreditsLimitReached or TrainingDisabled.

2. Poll browseai_query: operation team, field draftTables with
   field_arguments {"draftTables": {"draftTableId": "<id>"}}.
   Select draftMetadata (preview status, draftSyncStatus, isBoundToSuggestion,
   structureVersion, instructions) and tableList (id, name, parentTableId).
   Wait until the preview status is done or incomplete and draftSyncStatus is
   synced. Stop on failed or missingData.

3. Read the columns: team.draftTable with
   field_arguments {"draftTable": {"draftTableId": "<id>", "tableId": "<tableList id>"}},
   fields columns {id name description dataType hiddenAt}.

4. browseai_update_draft_table_columns to fix names and descriptions, or
   browseai_update_draft_table_input_parameter_values to repoint the origin URL.

5. browseai_submit_draft_table_preview_request, then poll again (step 2).

6. browseai_apply_draft_table_name, then browseai_approve_draft_table.
   Returns the robot and its first task.

7. Poll that task until it finishes. Approval only queues the first run, so the
   table is empty until then.
```

Field names under `draftMetadata` are confirmed with `browseai_query_schema`
(`names: ["team"]`, `path: "draftTables.draftMetadata"`). If a field you select
is rejected, list what is exposed and use that; do not guess.

Country codes come from the `proxyLocationCountries` operation (`code` is the
three-letter form). A two-letter code is rejected. If no country is passed, the
robot does not necessarily run from the site's market, so always pass it for a
site whose content depends on location.

## Things that catch people out

- **The first preview starts on its own** after column suggestion. Do not call
  `browseai_submit_draft_table_preview_request` before the first poll settles,
  or you restart it. `isBoundToSuggestion` is true while suggestion is running.
- **Column ids from before suggestion finished are stale.** Re-read the columns
  after the first preview settles; `structureVersion` changes when columns are
  rewritten.
- **A preview request is rejected when nothing changed** since the last one.
- **`instructions` on a preview request replaces the previous instructions.**
  Read `draftMetadata.instructions` first and resend what should stay.
  `rediscoverColumns: true` clears every column and lets the AI choose again.
- **Always preview after a column edit, then approve.** The preview is the
  only check that the edit did what you meant, and a robot cannot be deleted
  through the MCP.
- **The preview is a sample.** It covers only the first pages and items of a
  listing, so a preview can look complete on a catalogue of thousands. Judge
  coverage from the first real task.
- **Approving twice returns the same robot and task.** It is safe to retry an
  approve call that timed out.
- **A monitor configured on the draft in the dashboard is created at approval**
  and starts running on its schedule. Ask the user whether one was set.

## Editing columns

`browseai_update_draft_table_columns` changes one column per call.
`request.type` picks the action and its matching field:

| `type` | Field | Effect |
|---|---|---|
| `upsert` | `upsert.column` | Add a column (no `columnId`) or edit one (with `columnId`) |
| `hide` / `show` | `{tableId, columnId}` | Change what the draft shows |
| `showAll` | `{tableId}` | Show every hidden column |
| `unlink` | `{tableId, columnId}` | Detach the column from what it captures |
| `delete` | `{tableId, columnId}` | Remove the column; its settings are not kept |

An `upsert.column` takes `tableId` (from `tableList`, not the draft id),
`name`, `type` (`single` for a page-level value, `list` for a repeating one),
and optionally `description` and `position`. A new captured column needs
`robotProviderData` (`{}` for captured text; `listLimit` and
`capturedScreenshot` are set there). A formula column uses
`formulaProviderData.formula` instead.

Deleting a field the page never states is the way to let a `missingData`
preview proceed. Read the draft first if the column may need restoring.

### Capture names that formulas will process

Name a capture `_field`, hide it, and deliver `field` from a formula column.
Formula columns added to a draft survive approval. Do not ask the trainer for a
converted, rounded or reformatted figure that a formula can produce. See
[formulas.md](formulas.md).

## Retraining an existing robot

Pass `request.robotId` to `browseai_create_draft_table`. The draft opens on the
robot's current columns, and approving it gives the robot a new version that
its tasks, monitors and bulk runs use from then on.

- Read the robot's `retraining` field first. It says which training systems can
  retrain the robot and why the others cannot.
- A robot that clicks or types is rejected unless
  `request.collectsInstructions` is true and `request.instructions` says how to
  reach the data.
- `robotId` always means "retrain this robot". It is not a way to copy another
  robot's columns into a new one.
- On a retrain, `incomplete` means some columns kept from the old version came
  back empty. It is approvable, but check which ones before approving.

## When the preview is wrong, in the order to try

1. **Rewrite the column description.** Add a quoted example, "just the number",
   or "leave blank if absent". Most not-found and wrong-format results come
   from an under-specified description.
2. **Repoint the origin URL** if the page was wrong (a search page instead of a
   results page, a login interstitial).
3. **On a block** (bot detection, captcha, access denied), let the training
   session finish its own retries, then set
   `preferredLocationCountryCode` to the site's market and try once more.
4. **If it still fails**, stop and tell the user what the preview reported.
   The remaining options are recording the robot in the Browse AI dashboard
   or contacting Browse AI support with the preview's message.

A site that refuses a plain HTTP request may not refuse a robot. Judge
reachability from a preview or a task.

## What to check in every preview

- Each row holds one item's values, with nothing from the neighbouring item.
- Values keep the whitespace and URLs the page has. Say so in the column
  description if the raw value is needed.
- Pagination follows the listing's own "next" or "load more" control, and the
  preview's rows continue past the first page.
- A value that is absent on the page is an empty cell, not a placeholder such
  as "Sign in to see price".
- Every captured value is one a visitor can see on the page.

## After approval, before the first real run

- **Check which columns the first task left empty.** Read `capturedTexts` on
  the first task and judge it by what it captured, not by its status.
- **Read the list limit input.** A listing's row limit is an input parameter on
  the robot (`currentVersion.defaultInputParameters`). Pass a larger value when
  queueing tasks if the listing is longer than the default.
- Read `maximumRetrials` and `automaticTaskRetry` on the robot, so you know
  whether a failed task will be tried again before you judge it.

## Limits

- Training is refused when the workspace's AI allowance and credits cannot
  cover it. `team.aiBudget` and `team.remainingAiBudget` show the allowance;
  `team.remainingCredits` shows credits. They are separate gates: the allowance
  covers training and previews, credits cover the first task at approval.
- Each new website counts toward the workspace's websites limit
  (`team.willExceedSitesLimit` with an `originUrl` argument checks before you
  start), and each robot toward `team.maxRobots`.
- No tool discards a draft. Do not create drafts to explore.
