# Browse AI

Official [Browse AI](https://www.browse.ai) plugin for Claude. Install it when Claude needs data
from a website: prices, listings, jobs, reviews, directories, search results, or a page you want
watched for changes.

## What it adds

- **The Browse AI connector** (`https://mcp.browse.ai/mcp`). Claude can read your workspace, run
  robots once or in bulk, set up monitors that report page changes, and export what was captured.
- **Four skills** that teach Claude how to use it well:

| Skill | Use it for |
|---|---|
| `browse-ai` | Working with a workspace: reading data, running robots, monitors, failed runs |
| `scrape` | Getting data from a page: a one-time read, or a handover to a dataset build |
| `scrape-dataset` | Training or fixing a robot, running it across many pages, shaping and exporting its table |
| `qa-scraped-data` | Checking scraped data before you rely on it |

## Install

In Claude Code:

```
/plugin install browse-ai --marketplace BrowseAI-Official/BrowseAI-Plugin
```

## What you need

A Browse AI account. The first time Claude uses the connector, it opens your browser so you can
sign in to Browse AI and authorize access. There is no API key to copy.

Claude asks before it does anything that visits a website, spends credits, creates something that
runs on a schedule, or sends data to an integration.

## Help

- Documentation and support: https://help.browse.ai
- Privacy policy: https://www.browse.ai/legal/privacy
- Terms of service: https://www.browse.ai/legal/terms
- Source: https://github.com/BrowseAI-Official/BrowseAI-Plugin

This folder is generated from the repository's sources. Changes belong in the repository root.
