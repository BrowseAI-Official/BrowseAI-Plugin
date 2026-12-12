# What to extract, and how far a robot should go

Use this before adding a capture, a click or a second page. Back to
[SKILL.md](../SKILL.md).

The fields the user asked for are the scope. Deliver a field when it can be
extracted reliably, and say plainly when it cannot. Do not quietly leave a
requested column blank.

## What robots extract well

Robots are built for data that is inherently structured: values that already
exist as separate fields in the site's backend and are rendered into a
repeating layout (a product title, a price, a SKU, a row in a table).

Values that only appear in free-running paragraphs or hand-edited rich text
are worth capturing only when they are easy to select.

### Easy: extract it

Any one of these is enough:

- There is a stable anchor, such as a number next to a fixed label, that does
  not clash with similar content on the same page.
- The pages share nearly the same structure, so one selector or a handful of
  selectors covers them all.
- There are only a few pages, so one selector per page is acceptable.
- The value can be derived with a table formula from something that is already
  easy to capture.

### Not easy: do not extract it, set expectations

- More than a handful of pages or list items, each with a different,
  inconsistent, manually built layout.
- The value has to be derived and a table formula cannot derive it.

When a field is not easy, a blank cell is not a defect. Tell the user it
cannot be extracted reliably and why.

## PDF and Word files

Robots do not extract text from inside PDF or Word files. Do not plan a field
around a brochure or a `.docx`, and do not treat "the number is in the PDF" as
a missing capture. A robot can capture the link to the file.

## How far to navigate

Each extra interaction adds fragility and maintenance.

- One or two steps deeper from the origin URL on the same site, including a
  subdomain of the same registrable domain, is usually fine.
- Moving to a different website is usually not fine when the two sites are not
  coupled. If either changes, the robot breaks.

A host that fails once is not a navigation problem. Retry before ruling the
step out.

## What this means when checking results

A value that is published somewhere on a page but blank in the data is a
defect only if it is published and reliably selectable under the rules above.
The `qa-scraped-data` skill covers how to check and report that.
