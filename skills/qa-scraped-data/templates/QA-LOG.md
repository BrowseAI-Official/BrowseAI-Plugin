# QA log: <dataset or robot name>

<!--
Optional, and only if the user wants a record kept between runs. Keep it next to the dataset's
schema and field rules. Newest first. Its job is to give the next run something to compare
against (check 31) and to stop the same known gaps being rediscovered every time.
-->

**Robot**: <name and id>
**Expected schema**: <path or link>
**Field rules**: <path to the field rules JSON, or "none">

## Runs

| Date | File checked | Export scope | Verdict | Failed checks | Report |
|---|---|---|---|---|---|
| <YYYY-MM-DD> | <file name> | <bulk run, task ids, grouped or not> | <not ready / usable with defects / unverified / pass> | <4, 14> | <path or link> |

## Fields recorded as not published by the source

Established by opening pages, per check 14. A field listed here is passed to
`--not-published` on later runs, so an empty column for it is expected rather than a blocker.
Re-check an entry when the source redesigns its pages.

| Field | Applies to | Checked on | Reason | Evidence |
|---|---|---|---|---|
| <field> | <all records, or which category> | <YYYY-MM-DD> | <not on any page / only inside a PDF or Word file / on the page but not reliably selectable> | <pages read, and what they show> |

## Standing limits

Things that will be `can't tell` on every run until something changes, so nobody rediscovers
them each time.

- <YYYY-MM-DD> <What cannot be checked, and what it would need.>

## Decisions from the user

Rules the user gave that later runs should apply without asking again.

- <YYYY-MM-DD> <The rule, in their words where possible, and which check it settles.>
