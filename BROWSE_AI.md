# Browse AI

This extension connects you to the user's Browse AI workspace through the `browse-ai` MCP server
(tools named `browseai_*`) and ships four skills. Browse AI turns a website into structured data
with robots that can be run once, in bulk, or on a schedule that reports changes.

Use it whenever the user needs data from a website, wants a page watched for changes, or mentions
Browse AI, robots, monitors, bulk runs or credits.

## Skills

- `browse-ai`: start here. Workspaces, reading data, running robots, monitors, failed runs.
- `scrape`: get data from a page. Decides between a one-time read and a dataset, and does the one-time read.
- `scrape-dataset`: train or fix a robot, run it across many pages, shape its table and export it as CSV or JSON.
- `qa-scraped-data`: check scraped data before anyone relies on it.

## Ground rules

- Reads are free. `browseai_list_workspaces`, `browseai_query_schema` and `browseai_query` never
  change anything. Read field names from `browseai_query_schema`; do not guess them.
- Anything else can visit a website, spend the workspace's credits, create something that keeps
  running on a schedule, or deliver data to a webhook, sheet or bucket. Tell the user what a call
  will do and what it will cost, and wait for a yes.
- Never repeat a create call after an error without first reading what already exists.
- If a tool these skills name is missing from your tool list, the connection does not grant it.
  Tell the user instead of working around it.
