# The table formula language

Formula columns use a spreadsheet-style language. This file lists what it has,
where it behaves differently from a spreadsheet, and recipes that work. The
public documentation is in the Browse AI help center: search it with
`browseai_search_docs` (for example "formula columns") and read an article with
`browseai_get_doc`.

Every formula here should still be run through `dataTableCalculatedCells` on real
rows before it is saved. See the test step in the skill.

## Contents

- [Syntax](#syntax)
- [Functions](#functions)
- [Behaviour to know before you write one](#behaviour-to-know-before-you-write-one)
- [Regular expressions](#regular-expressions)
- [Recipes](#recipes)
- [Numbers and prices](#numbers-and-prices)
- [Values that survive Excel](#values-that-survive-excel)

## Syntax

| Form | Meaning |
|---|---|
| `{column name}` | The value of a capture, input parameter or formula column in the same row |
| `"text"` | A text literal |
| `1`, `0.8` | A number |
| `FUNCTION(args)` | A function call. Function names are upper case |
| `+ - * /` | Arithmetic |
| `> < >= <= = <>` | Comparison |

- Do not start a formula with `=`.
- There is no `&` operator. Join text with `CONCAT` or `CONCATENATE`.
- There is no `LET`, no lambda and no cell addressing. A formula sees one row.
- Newlines inside a formula are allowed, so long formulas can be laid out.
- System columns can be referenced like any other: `{Origin URL}`,
  `{Extract Date}`. `YEAR({Extract Date})`, `MONTH(...)` and `DAY(...)` work, so
  a rule that depends on when the row was extracted needs no typed-in year.
- A formula column can reference another formula column that already exists.

## Functions

```
ABS AND CEILING CHAR CLEAN CODE CONCAT CONCATENATE DAY DOLLAR EXACT FALSE FACT
FIND FIXED FLOOR IF IFERROR IFNA IFS INT ISBLANK ISERR ISERROR ISLOGICAL ISNA
ISNONTEXT ISNUMBER ISTEXT LEFT LEN LOWER MID MOD MONTH N NA NOT NUMBERVALUE OR
PI POWER PROPER QUOTIENT REPLACE REPT RIGHT ROUND ROUNDDOWN ROUNDUP SEARCH SIGN
SQRT SUBSTITUTE SWITCH T TEXT TEXTJOIN TO_TEXT TRIM TRUE TRUNC UNICHAR UNICODE
UPPER VALUE XOR YEAR REGEXEXTRACT REGEXMATCH REGEXREPLACE JQ PREVIOUS
```

An unknown function returns an error from the test, so a quick test settles
whether a function exists.

## Behaviour to know before you write one

- **`TRUE` and `FALSE` are functions.** Write `TRUE()` and `FALSE()`, including
  inside `IFS` and `TEXTJOIN`. A bare `TRUE` is an error.
- **Function arguments turn a numeric-looking string into a number.** A column
  that is just `{_credits}` exports the text `"180"`; `IFERROR({_credits}, "")`
  exports the number `180`. `IF` does the same to its result. To keep text, wrap
  the outside in `CONCAT(..., "")`. Decide per column whether the output should
  be a number or text and check the type in a JSON export.
- **`IF` evaluates every branch.** An error in any branch fails the whole call,
  even if that branch is not the one chosen. Never put `FIND`, `LEFT` or `MID` in
  a branch without `IFERROR` around it. Always write the third argument: a
  two-argument `IF` returns `FALSE` when the condition is false.
- **`IFS` ignores a trailing default.** `IFS(cond1, "a", cond2, "b", "other")`
  does not fall through to `"other"`. Use nested `IF` when there is an else case.
- **`SWITCH` needs a default.** With no match and no default it returns an empty
  object instead of a blank.
- **`TRIM` collapses all whitespace runs, including line breaks,** into single
  spaces. To strip only the ends of a multi-line cell, use `REGEXREPLACE`.
- **`CLEAN` removes a line break without leaving a space**, so `"6\nSemesters"`
  becomes `"6Semesters"`. Substitute a space instead (recipe below).
- **`CONCAT` of a blank still emits its separators.** Guard each optional part
  with its own `IF(NOT(ISBLANK(...)), ..., "")` or the output ends in `"; "`.
- **`JQ` returns the text `null`** for a missing path or a JSON null, and
  `IFERROR` does not catch that. Compare with `"null"` explicitly (recipe below).
- **`PREVIOUS({column})`** can return an empty string in both the test and an
  export. Confirm it on an export of your robot before building anything on it.
- **A literal bullet character (`•`) can corrupt a neighbouring branch** of the
  same formula. Write it as `UNICHAR(8226)`. More generally, prefer
  `UNICHAR(<code>)` for non-ASCII characters in formulas.

## Regular expressions

`REGEXMATCH`, `REGEXEXTRACT` and `REGEXREPLACE` use the RE2 engine.

- No lookahead or lookbehind, no lazy quantifiers (`*?`), no backreferences in a
  pattern. `(?i)`, `(?m)` and non-capturing groups `(?:...)` work.
- **`REGEXEXTRACT` returns the last capture group of the first match**, and `""`
  when nothing matches. `IFERROR` does not catch that empty result. Guard with
  `IF(REGEXMATCH(col, pattern), REGEXEXTRACT(col, pattern), fallback)`, keep
  other groups non-capturing, and use no group at all to get the whole match.
- **`REGEXREPLACE` replaces every match.** `$1` works in the replacement. `"\n"`
  in the replacement inserts a literal backslash and `n`; use `CHAR(10)` for a
  line break.
- **`\s` does not match a non-breaking space** (character 160), which pages often
  put between a label and its value or inside prices. Normalise first:
  `SUBSTITUTE({_field}, CHAR(160), " ")`.
- **A character class containing an accented letter may not match it.** Use
  alternation: `(?:duração|duracao)`, not `dura[çc][ãa]o`.
- **Backslashes must arrive single.** The formula the server stores should read
  `\d`, not `\\d`. A doubled backslash matches nothing, and the symptom is a
  `REGEXEXTRACT` that returns `""` on every row while patterns without
  backslashes work.
- The text of an HTML table captured as one value often has no separator between
  cells (`Annual fee697.00`), so a positional pattern should not require
  whitespace between a label and its value.

## Recipes

**Turn a page line break into a space.**

```
TRIM(SUBSTITUTE({_duration}, CHAR(10), " "))
```

**Fall back across two page layouts**, labelling what is emitted and guarding
each optional part:

```
IF(NOT(ISBLANK({_total_price})), {_total_price},
  IF(NOT(ISBLANK({_fee_first_year})),
    CONCAT({_fee_first_year}, " (first year)",
      IF(NOT(ISBLANK({_fee_later_years})), CONCAT("; ", {_fee_later_years}, " (later years)"), "")),
  ""))
```

**Extract with a guard**, so a miss gives the fallback and not `""`:

```
IF(REGEXMATCH({_details}, "SKU:\s*[A-Z0-9-]+"),
  REGEXEXTRACT({_details}, "SKU:\s*([A-Z0-9-]+)"),
  "")
```

**Keep a numeric-looking value as text** (a count such as `180` that must stay a
string in a JSON export):

```
CONCAT(IFERROR({_credits}, ""), "")
```

**Read a field out of captured JSON.** When a page embeds its data as JSON and
the robot captures that as text, `JQ` takes a path first and the column second.
Numbers come back as text.

```
JQ(".offer.price.grossPrice", {_page_json})
```

Guard a path that can be absent or null:

```
IFERROR(
  IF(EXACT(JQ(".brand.displayName", {_page_json}), "null"),
    {_brand_fallback},
    JQ(".brand.displayName", {_page_json})),
  {_brand_fallback})
```

`JQ` limits:

- The program cannot contain a string literal; the formula parser rejects the
  escaped quotes. Return bare values (`.items[].slug` gives one per line) and
  build the final text around them with `REGEXREPLACE`, for example
  `REGEXREPLACE(JQ(".items[].slug", {_json}), "(?m)^([a-z0-9-]+)$", "https://example.com/$1")`.
- Quoted-key paths such as `.["@graph"]` do not parse. For JSON-LD with `@graph`
  or `@type` keys, extract with `REGEXEXTRACT` instead, for example
  `REGEXEXTRACT({_product_json}, "(InStock|OutOfStock|PreOrder)")`.
- Test the row where the object is empty, not only rows where the path exists.

Hide the raw JSON capture once the fields you need have their own columns.

## Numbers and prices

**Do not strip "everything that is not a digit".** That formula turns separators
and ordinals into numbers that look like prices. A fee schedule captured as
`1st year: 8,400.00 2nd year: 8,400.00` can come out as `1`, taken from `1st`,
and `1` reads as a price, not as an error. A wrong number that looks plausible is
worse than a blank.

- **Match the shape of the value, not its length.** Recognise a schedule by its
  own marker (an ordinal or year label before the amount, a unit after it) and
  return empty from that branch, or extract the one amount the column means.
- **Do not guard on the number of digits or on a minimum amount.** Real prices
  can be small, and a length guard blanks them to catch a one-digit artefact.
- **Verify against a row whose published value you have read yourself**, and not
  only the rows the fix was aimed at.

**Decimal commas.** In `3.249,50` the dot groups thousands and the comma is the
decimal separator. Converting the comma to a dot and calling `VALUE()` fails on
such values, and `NUMBERVALUE` with a comma decimal does not treat a `.NNN` tail
without a comma (`1.299`) as grouping. Remove the grouping characters first, then
convert the decimal separator, and test on rows with and without decimals. Only
do this for a source you know uses that format: the same formula turns a
dot-decimal `12.5` into `125`.

**Number or text.** See the note on numeric-looking strings above. In a JSON
export a number and a string are different values, so check the type of each
numeric column in one JSON export when the consumer cares.

## Values that survive Excel

When a CSV is opened in Excel by double-clicking, Excel converts values that look
like dates or numbers. A correct `07-09-2026` can display as `#####` or gain a
`00:00` time, and a range such as `5-15` (seats, ages, weeks) becomes a date.

Only act on this when the user says the file is opened in Excel that way. Then:

- **Fix it in the column's formula**, not in the exported file, and not by
  explaining to the reader how to import a CSV.
- **Rewrite the value into a form Excel leaves as text.** A range `5-15` becomes
  `5 to 15`. A numeric date becomes a written-out date in the reader's language.
- **Wrap the existing formula once**, so it does not have to be repeated in every
  branch, and use anchored patterns so every other value passes through
  unchanged:

```
REGEXREPLACE(
  TRIM(CONCAT(<existing formula>, "")),
  "^([0-9]{1,3}) ?- ?([0-9]{1,3})$",
  "$1 to $2")
```

- Wrap only the columns that actually hold such values. Exporting the same tasks
  again should then change only those cells.
- Excel's conversion rules depend on the reader's regional settings, and in some
  settings a written-out date is converted too. After the change, have the user
  open the new file the way they normally do and confirm the columns display as
  intended.
