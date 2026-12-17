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

## What the connector can change

Reading your workspace changes nothing and costs nothing. The connector can also make these changes
in the Browse AI workspaces you sign in to, where your role in the workspace allows them:

- **Spend credits.** Running a robot, rerunning tasks, starting a bulk run, saving a robot from a
  draft, adding a prebuilt robot, and creating or changing a monitor or a workflow visit websites and
  spend your workspace's credits. Monitors and workflows keep spending on their schedule until you
  pause or delete them. Training a robot with AI uses your plan's AI allowance, then credits. The
  connector cannot buy credits, change your plan, or see payment details.
- **Send data.** It exports a robot's data to a download link, or to the Amazon S3 bucket or Google
  Sheets already connected to that robot, once or on a schedule. A run also starts the webhooks,
  Google Sheets and Airtable syncs that you set up for the robot in the dashboard. Monitors email you
  when the data changes. It cannot set up new integrations.
- **Delete.** It deletes monitors, scheduled exports, workflows and formula columns, removes columns
  from a draft robot, and stops a bulk run, which cancels its remaining tasks. These cannot be
  undone. It cannot delete robots, tasks or captured data.
- **Change settings.** A robot's name, the country it runs from, its default inputs and its table
  columns, and your own notification settings.
- **Change access.** Nothing. It cannot invite or remove members, change roles, create API keys or
  change workspace settings, and it does not publish anything.

Claude tells you what each change did and what it cost, and asks first when a request is unclear or
would cost more than you are likely to expect.

## What the connector sends Browse AI

Each tool call includes a one-sentence reason for the call and the name of the AI model, never your
messages or a copy of the conversation. Browse AI stores them with each change, so you and your team
can see why an agent changed your workspace, and uses them to improve these tools. Browse AI never
sells them.

## Help

- Documentation and support: https://help.browse.ai
- Privacy policy: https://www.browse.ai/legal/privacy
- Terms of service: https://www.browse.ai/legal/terms
- Source: https://github.com/BrowseAI-Official/BrowseAI-Plugin

This folder is generated from the repository's sources. Changes belong in the repository root.
