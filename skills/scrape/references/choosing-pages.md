# Choosing the pages to extract

Read this before training a robot. Back to [SKILL.md](../SKILL.md).

The pages you start from decide how many tasks, credits and wasted rows follow. Decide which
detail pages are actually needed, then pick the cheapest way to get only those. In the two-robot
shape, robot A finds the links and robot B extracts each page.

## 1. The site's sitemap, read with a prebuilt sitemap robot

**Never train a robot on a sitemap.** Browse AI has two prebuilt robots made for sitemap files.
They read the XML directly, so they are quicker and more dependable than a robot trained on how
a browser displays the file, and they need no training.

| The file contains | Prebuilt robot (`slug`) | Inputs | Captured list |
|---|---|---|---|
| `<urlset>` with `<url>` entries: the page URLs themselves | `extract-urls-sitemap-url-set` | `originUrl`, `sitemap_limit` | `Sitemap URLset`, with `loc` and `lastmod` |
| `<sitemapindex>` with `<sitemap>` entries: links to other sitemap files | `extract-sitemap-links-sitemap-index` | `originUrl`, `sitemap_index_limit` | `Sitemap Index`, with `loc` and `lastmod` |

Find them with the `sharedRobot` operation (`sharedRobotSlug`), or list `sharedRobots` and match
"sitemap" in the title. Read `id`, `available` and `defaultInputParameters` from the template; the
input names and limits above are what the templates had when this was written.

### Using them

1. **Find the sitemap.** The `Sitemap:` line in `robots.txt`, then `/sitemap.xml`. The robots
   accept a URL that ends in `.xml` or `.xml.gz`.
2. **Open it and see which kind it is.** A sitemap index lists child sitemaps; a URL set lists
   pages. Large sites publish an index whose children are split by type (products, categories,
   articles) or by language. Pick the children that hold the wanted pages.
3. **Reuse an installed copy.** Look in `team.robots` (`search: "sitemap"`) before installing. One
   installed sitemap robot reads any site's sitemap: run it with `browseai_trigger_task` and a
   different `originUrl`.
4. **Otherwise install it** with `browseai_create_robot_from_shared_robot`, passing the sitemap
   URL and the limit as `inputParametersValue`. It runs its first task at once on credits, so get
   the user's yes first.
5. **For an index**, run the index robot, then run the URL-set robot on each child sitemap you
   need: as a bulk run with one `originUrl` per child, or through a workflow from the index
   robot's `loc` to the URL-set robot's `originUrl`.
6. **Filter in the table, then hand over.** A formula column on the URL-set robot's list table
   keeps the matching URLs (by SKU, brand, category, language or a product-type path), and a
   workflow sends them to robot B. See [list-and-detail.md](list-and-detail.md).

### Before sizing one

- **Every list row costs credits.** A sitemap with thousands of rows is expensive per run even
  though it is one task. Read `estimateCreditUsage` with the inputs you will send and state the
  cost per run, and per month if it will be monitored, before the user agrees.
- **The row limit is an input.** Send a limit large enough for the file. Each robot captures up
  to 10,000 rows per task. A file with more than that returns its first 10,000; say so, and use
  the site's smaller child sitemaps where they exist.
- **A `<loc>` wrapped in CDATA keeps its wrapper** in the captured value. Extract the URL in the
  filter column with a formula such as `REGEXEXTRACT({loc}, "https?://[^\]\s<>]+")`.
- **Shop sitemaps list things that are not catalogue products.** Shopify gift apps, for example,
  add free-gift clones with their own handles. Filter them out in the column that feeds the
  workflow.
- **A sitemap that returns 404 from your own environment has not necessarily moved.** Geo-routed
  stores answer differently by country. Read the robot's last task before reporting a broken
  source.
- **Test the sitemap robot before any workflow points at it**, or pass
  `triggerWorkflowsIfExist: false` on the test task. Otherwise the test cascades into robot B.

A sitemap that cannot be filtered to the wanted pages is not useful; go to option 2. Shop
sitemaps often carry a slug and the shop's own article id, never the manufacturer part number the
user searches by.

## 2. One search-results URL per identifier

If the user wants specific SKUs, part numbers, EANs or article ids, and the site has a
search-results URL that takes the identifier as a query parameter, that URL is robot A's origin.
Train on one identifier.

Typing into a search box is an interaction. A results URL that already carries the query is an
ordinary public page and is easy to train on.

### When one identifier returns several products

Do not start by sending every hit to robot B. Resolve the identifier on the results page first,
from what the page displays:

1. **Capture the identifier each result card shows** (part number, EAN, brand and model) next to
   its link, and add a formula column on robot A's list table that keeps a link only when its
   identifier equals the one searched. Map that column into the workflow, so robot B receives
   only matching pages. Hits that all carry the searched identifier are separate listings of the
   same product and all go to B.
2. **When the cards show no identifier**, run the hits through B and keep exact matches on B's
   table. Do not take the first card. Several listings of the same identifier stay several rows.

A robot captures what a visitor can see on the page. If the identifier is only inside the page's
scripts and never displayed, a robot will not return it; use option 2 of this list.

A shop's own article id may return one product where the manufacturer part number returns
several. Per-identifier search usually beats a category crawl on volume.

The previous export's URL list is not the full set of identifiers. Rerunning B on those URLs
cannot find products that export never had. When coverage is questioned, search the missing
identifiers, not the last export.

## 3. A listing or category page

Use a category listing when the user wants everything in that category, or the whole catalogue
and no filterable sitemap exists. It is not a way to find a list of specific products.

## Traps

- **Do not scrape a superset and filter afterwards.** Extracting a category of 2,000 to keep 500
  spends credits and IP reputation on rows that are thrown away, and the extras then have to be
  explained.
- **Bind a list capture to the result grid, not a carousel.** A promotional carousel on page one
  looks like a short list. Compare robot A's row count with the site's own total before anything
  consumes it.
- **A "successful" paginated search can be a short one.** Some sites stop serving later pages to
  automated traffic while the task still succeeds with the first page or two. Compare the row
  count with the site's stated result count.
- **Check the country on the page itself.** The currency of every price and the delivery
  location are the evidence. Rerun any row that shows another country's version of the page.
- **A value can move between page variants.** A brand line, for example, may sit in a different
  element on pages for large brands. Check a page of each variant, and retrain on the variant
  that comes back empty.
- **A queued URL must fit the page the robot was trained on.** A detail robot run on a listing
  URL, or on another site section with a different layout, fails on its first capture for every
  URL. Run one URL of each kind before queuing the set.
