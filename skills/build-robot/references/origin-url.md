# Picking the origin URL

Read this before training a robot. Back to [SKILL.md](../SKILL.md).

The origin URL decides how many tasks, credits and wasted rows follow. Decide
which detail pages are actually needed, then pick the cheapest way to get only
those. In the two-robot shape, robot A finds the links and robot B extracts
each page.

## 1. A sitemap, when its URLs can be filtered

To find detail-page URLs, open the sitemap first: the `Sitemap:` line in
`robots.txt`, then `/sitemap.xml`, then every child of a sitemap index. Do
this even if robot A ends up trained on an HTML page.

If the `<loc>` values can be filtered to the wanted URLs (by SKU, brand,
category, language, or a product-type path), robot A extracts the sitemap in
one task, a table formula column keeps the matching URLs, and a workflow sends
them to robot B. One sitemap task beats paginating a listing.

Before sizing one:

- **Every list row costs credits.** A sitemap with tens of thousands of rows
  is expensive per run even though it is one task. Read
  `estimateCreditUsage` with the inputs you will send and state the cost per
  run, and per month if it will be monitored, before the user agrees.
- **The row limit is an input on the robot.** Read
  `currentVersion.defaultInputParameters` for the limit input and its maximum,
  and send a value large enough for the file.
- **A `<loc>` wrapped in CDATA keeps its wrapper** in the captured value.
  Extract the URL in the filter column with a formula such as
  `REGEXEXTRACT({loc}, "https?://[^\]\s<>]+")`.
- **Shop sitemaps list things that are not catalogue products.** Shopify gift
  apps, for example, add free-gift clones with their own handles. Filter them
  out in the column that feeds the workflow.
- **A sitemap that returns 404 from your own environment has not necessarily
  moved.** Geo-routed stores answer differently by country. Read the robot's
  last task before reporting a broken source.
- **Test a new robot A before any workflow points at it**, or pass
  `triggerWorkflowsIfExist: false` on the test task. Otherwise the test
  cascades into robot B.

A sitemap that cannot be filtered is not useful; go to option 2. Shop sitemaps
often carry a slug and the shop's own article id, never the manufacturer part
number the user searches by.

## 2. One search-results URL per identifier

If the user wants specific SKUs, part numbers, EANs or article ids, and the
site has a search-results URL that takes the identifier as a query parameter,
that URL is robot A's origin. Train on one identifier.

Typing into a search box is an interaction. A results URL that already carries
the query is an ordinary public page and is easy to train on.

### When one identifier returns several products

Do not start by sending every hit to robot B. Resolve the identifier on the
results page first:

1. **JSON or JavaScript in the HTML.** If a `<script>` blob maps each hit to a
   manufacturer part number, EAN or MPN, send robot B only the URLs whose
   identifier equals the one searched. Hits that all carry the searched
   identifier are separate listings of the same product and all go to B.
2. **Only then** run the remaining pages through B and keep exact matches. Do
   not take the first card. Several listings of the same identifier stay
   several rows.

A shop's own article id may return one product where the manufacturer part
number returns several. Per-identifier search usually beats a category crawl
on volume.

The previous export's URL list is not the full set of identifiers. Rerunning B
on those URLs cannot find products that export never had. When coverage is
questioned, search the missing identifiers, not the last export.

## 3. A listing or category page

Use a category listing when the user wants everything in that category, or the
whole catalogue and no filterable sitemap exists. It is not a way to find a
list of specific products.

## Traps

- **Do not scrape a superset and filter afterwards.** Extracting a category of
  2,000 to keep 500 spends credits and IP reputation on rows that are thrown
  away, and the extras then have to be explained.
- **Bind a list capture to the result grid, not a carousel.** A promotional
  carousel on page one looks like a short list. Compare robot A's row count
  with the site's own total before anything consumes it.
- **A "successful" paginated search can be a short one.** Some sites stop
  serving later pages to automated traffic while the task still succeeds with
  the first page or two. Compare the row count with the site's stated result
  count.
- **Check the country on the page itself.** The currency of every price and
  the delivery location are the evidence. Rerun any row that shows another
  country's version of the page.
- **A value can move between page variants.** A brand line, for example, may
  sit in a different element on pages for large brands. Check a page of each
  variant, and retrain on the variant that comes back empty.
