# QA report: <file or robot name>

<!--
Fill every section. Delete a section only when it is empty, except "Not checked", which stays
even when it says "nothing". Order findings worst first. One finding per bullet:
check number, field, count over total, one quoted cell, the page that shows it, where the fix
belongs. Link each page on its own name. No edits to the data are made by this report.
-->

**Checked**: <file name, format, n records by n columns>
**Source of the file**: <robot name and id, export scope (bulk run, task ids, grouped or not), export time. Or "local file supplied by the user, scope unknown">
**Expected schema**: <where it came from, or "not supplied">
**Compared against**: <previous file, or "no earlier file">
**Date**: <YYYY-MM-DD>

## Verdict

<One of: not ready (n blockers) / usable with n defects / unverified (n checks could not be judged) / pass>

<One or two sentences: the most important thing wrong, or what a pass was based on.>

## Blockers

- **Check <n>, <field>**: <what is wrong>, on <count> of <total> records. Example: `<cell value as it is in the file>` for <record key>. Seen on [<page name>](<url>): <what the page shows, quoted>. Fix: <table | robot | export scope>, <one line>.

## Defects

- **Check <n>, <field>**: <same shape as above>.

## Could not tell

- **Check <n>**: <what could not be judged, why, and what would settle it>.

## Needs a decision from you

<Questions that are the user's to answer, one line each, with the fact that decides them. A
field the schema does not list, a selection rule that was never stated, a count that depends on
which unit they mean.>

- <Question>? <What was found that makes it a question.>

## Not published by the source

| Field | Records | Pages read | Evidence |
|---|---|---|---|
| <field> | <all, or which> | <n, named> | <what the page shows instead, or where the value sits (PDF, another site)> |

## Clean

<Check numbers that passed, in one line. Say whether each was settled over the whole file or on
a sample, and how large the sample was.>

## Not checked

<Check numbers that were not run, each with the reason. "Nothing" if every check was run.>
