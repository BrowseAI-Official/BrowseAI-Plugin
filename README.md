# Browse AI Agent Plugin

Official [Browse AI](https://www.browse.ai) plugin for Claude Code, Cursor, Codex, GitHub Copilot, Gemini CLI and other AI agents (see [Agents supported](#agents-supported)). Install it when your agent needs data from a website. It gives the agent the Browse AI MCP server (`https://mcp.browse.ai/mcp`), to read your workspace, train and fix robots, run them once or in bulk, set up monitors that report page changes, and export what was captured. The server's instructions and tool descriptions tell the agent how to use it, so the plugin ships no skills.

## Getting started

Install the plugin from your agent's plugin marketplace, or with the command for your agent below. The first time the agent uses the MCP server, it opens your browser so you can sign in to Browse AI and authorize access. There is no API key to copy.

| Agent | Install |
|---|---|
| Claude Code | `/plugin install browse-ai --marketplace BrowseAI-Official/BrowseAI-Plugin` |
| Codex | `codex plugin marketplace add BrowseAI-Official/BrowseAI-Plugin`, then `codex plugin add browse-ai@browse-ai` |
| GitHub Copilot CLI | `copilot plugin marketplace add BrowseAI-Official/BrowseAI-Plugin`, then `copilot plugin install browse-ai@browse-ai` |
| Gemini CLI | `gemini extensions install https://github.com/BrowseAI-Official/BrowseAI-Plugin` |
| Cursor | Install **Browse AI** from the Cursor Marketplace |
| Any of the above, plus Grok Build, Kimi Code and VS Code | `npx plugins add BrowseAI-Official/BrowseAI-Plugin` |

On Claude Code older than 2.1.275, add the marketplace first with `/plugin marketplace add BrowseAI-Official/BrowseAI-Plugin`, then run `/plugin install browse-ai@browse-ai`.

To use only the MCP server in a client that has no plugin system, add a remote (Streamable HTTP) server with the URL `https://mcp.browse.ai/mcp`.

If you already added the Browse AI MCP server by hand, remove it after installing the plugin so your agent does not load the same tools twice.

## What you can ask for

- "Build a robot that extracts every product name, price and URL from this category page."
- "Monitor this pricing page every morning and tell me what changed."
- "Run my job-listings robot on these 200 URLs and export the results as CSV."
- "Why did last night's run fail?"
- "Check this export for missing rows and broken values before I load it."

## What the MCP server can change

Reading your workspace changes nothing and costs nothing. The MCP server can also make these changes in the Browse AI workspaces you sign in to, where your role in the workspace allows them:

- **Spend credits.** Running a robot, rerunning tasks, starting a bulk run, saving a robot from a draft, adding a prebuilt robot, and creating or changing a monitor or a workflow visit websites and spend your workspace's credits. Monitors and workflows keep spending on their schedule until you pause or delete them. Training a robot with AI uses your plan's AI allowance, then credits. The server cannot buy credits, change your plan, or see payment details.
- **Send data.** It exports a robot's data to a download link, or to the Amazon S3 bucket or Google Sheets already connected to that robot, once or on a schedule. A run also starts the webhooks, Google Sheets and Airtable syncs that you set up for the robot in the dashboard. Monitors email you when the data changes. It cannot set up new integrations.
- **Delete.** It deletes monitors, scheduled exports, workflows and formula columns, removes columns from a draft robot, and stops a bulk run, which cancels its remaining tasks. These cannot be undone. It cannot delete robots, tasks or captured data.
- **Change settings.** A robot's name, the country it runs from, its default inputs and its table columns, and your own notification settings.
- **Change access.** Nothing. It cannot invite or remove members, change roles, create API keys or change workspace settings, and it does not publish anything.

The MCP server tells the agent to say what each change did and what it cost, and to ask you first when a request is unclear or would cost more than you are likely to expect.

## What your agent sends Browse AI

Each tool call includes a one-sentence reason and the AI model's name, never your messages. Browse AI stores them with each change, so your team can see why an agent changed your workspace. Your agent may also send a short report when a tool fails or is missing something.

## Agents supported

| Agent | Manifest | MCP config |
|---|---|---|
| Claude Code | `.claude-plugin/plugin.json` | `agents/claude/.mcp.json` |
| Cursor | `.cursor-plugin/plugin.json` | `agents/cursor/mcp.json` |
| Codex | `.codex-plugin/plugin.json` | `agents/codex/.mcp.json` |
| GitHub Copilot | `.plugin/plugin.json`, then `.github/plugin/plugin.json` | `agents/open-plugin/.mcp.json` |
| GitHub Copilot, awesome-copilot listing | `copilot/plugin.json` | `copilot/mcp.json` |
| Gemini CLI | `gemini-extension.json` | inline |
| VS Code and other Open Plugin hosts | `.plugin/plugin.json` | `agents/open-plugin/.mcp.json` |
| Grok Build | `.grok-plugin/plugin.json` | `agents/grok/mcp.json` |
| Kimi Code | `.kimi-plugin/plugin.json` | inline |
| Antigravity | `.antigravity-plugin/plugin.json` | `mcp_config.json` |

`.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json` make this repository installable as a marketplace of its own in Claude Code, Codex and Copilot CLI. `server.json` is the listing for the [MCP Registry](https://registry.modelcontextprotocol.io), published after each release.

## Repository structure

Shared across all agents:

- `assets/`: the logo used in marketplace listings, a copy with a wider transparent margin for Antigravity, and a copy on a violet plate for Cursor's publisher form
- `BROWSE_AI.md`: the context file the Gemini CLI extension loads

Each agent also has its own manifest and MCP config, listed above. `scripts/validate.mjs` checks that they all agree with each other.

## Contributing and publishing

- [CONTRIBUTING.md](CONTRIBUTING.md): local testing, adding an agent, how releases work
- [PUBLISHING.md](PUBLISHING.md): the submission checklist for each marketplace
- [MCP_CLIENT_SUPPORT.md](MCP_CLIENT_SUPPORT.md): which MCP capabilities each supported agent implements, with the date it was last checked

## License

[MIT](LICENSE)
