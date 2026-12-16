# Browse AI

Official [Browse AI](https://www.browse.ai) plugin for Claude. Install it when Claude needs data
from a website: prices, listings, jobs, reviews, directories, search results, or a page you want
watched for changes.

## What it adds

The Browse AI connector (`https://mcp.browse.ai/mcp`). Claude can read your workspace, train and
fix robots, run them once or in bulk, set up monitors that report page changes, and export what was
captured. The connector's own instructions tell Claude how to use it.

## Install

In Claude Code:

```
/plugin install browse-ai --marketplace BrowseAI-Official/BrowseAI-Plugin
```

## What you need

A Browse AI account. The first time Claude uses the connector, it opens your browser so you can
sign in to Browse AI and authorize access. There is no API key to copy.

Running a robot visits the target website and spends your workspace's credits. Claude tells you what
each step did and what it cost, and asks first when a request is unclear or would cost more than you
are likely to expect.

## Help

- Documentation and support: https://help.browse.ai
- Privacy policy: https://www.browse.ai/legal/privacy
- Terms of service: https://www.browse.ai/legal/terms
- Source: https://github.com/BrowseAI-Official/BrowseAI-Plugin

This folder is generated from the repository's sources. Changes belong in the repository root.
