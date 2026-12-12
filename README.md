# Browse AI Agent Plugin

Official [Browse AI](https://www.browse.ai) plugin for Claude Code, Cursor, Codex, GitHub Copilot, Gemini CLI and other AI agents (see [Agents supported](#agents-supported)). Install it when your agent needs data from a website. It gives the agent:

- the Browse AI MCP server (`https://mcp.browse.ai/mcp`) to read your workspace, run robots once or in bulk, set up monitors that report page changes, and export what was captured
- the `browse-ai` skill: how to work with a workspace, read data, run robots and diagnose failed runs
- the `scrape` skill: get data from a page, either as a one-time read or by handing over to a dataset build when you need many pages or repeat runs
- the `scrape-dataset` skill: train or fix a robot, run it across many pages, shape its table into the columns you want and export it as CSV or JSON
- the `qa-scraped-data` skill: check scraped data before you rely on it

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
| Skills only, any agent that reads `SKILL.md` | `npx skills add BrowseAI-Official/BrowseAI-Plugin` |

On Claude Code older than 2.1.275, add the marketplace first with `/plugin marketplace add BrowseAI-Official/BrowseAI-Plugin`, then run `/plugin install browse-ai@browse-ai`.

To use only the MCP server in a client that has no plugin system, add a remote (Streamable HTTP) server with the URL `https://mcp.browse.ai/mcp`.

If you already added the Browse AI MCP server by hand, remove it after installing the plugin so your agent does not load the same tools twice.

## What you can ask for

- "Build a robot that extracts every product name, price and URL from this category page."
- "Monitor this pricing page every morning and tell me what changed."
- "Run my job-listings robot on these 200 URLs and export the results as CSV."
- "Why did last night's run fail?"
- "Check this export for missing rows and broken values before I load it."

Running a robot visits the target website and spends your workspace's credits. The skills tell the agent to estimate the cost and ask you before it runs anything, creates a monitor, or sends data to an integration.

## Agents supported

| Agent | Manifest | MCP config |
|---|---|---|
| Claude Code | `.claude-plugin/plugin.json` | `agents/claude/.mcp.json` |
| Cursor | `.cursor-plugin/plugin.json` | `agents/cursor/mcp.json` |
| Codex | `.codex-plugin/plugin.json` | `agents/codex/.mcp.json` |
| GitHub Copilot | `.plugin/plugin.json`, then `.github/plugin/plugin.json` | `agents/open-plugin/.mcp.json` |
| Gemini CLI | `gemini-extension.json` | inline |
| VS Code and other Open Plugin hosts | `.plugin/plugin.json` | `agents/open-plugin/.mcp.json` |
| Grok Build | `.grok-plugin/plugin.json` | `agents/grok/mcp.json` |
| Kimi Code | `.kimi-plugin/plugin.json` | inline |
| Antigravity | `.antigravity-plugin/plugin.json` | `mcp_config.json` |

`.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json` make this repository installable as a marketplace of its own in Claude Code, Codex and Copilot CLI. `server.json` is the listing for the [MCP Registry](https://registry.modelcontextprotocol.io).

## Repository structure

Shared across all agents:

- `skills/`: the skill files every surface loads
- `assets/`: the logo used in marketplace listings
- `BROWSE_AI.md`: the context file the Gemini CLI extension loads

Each agent also has its own manifest and MCP config, listed above. `scripts/validate.mjs` checks that they all agree with each other.

## Contributing and publishing

- [CONTRIBUTING.md](CONTRIBUTING.md): local testing, adding an agent, how releases work
- [PUBLISHING.md](PUBLISHING.md): the submission checklist for each marketplace
- [MCP_CLIENT_SUPPORT.md](MCP_CLIENT_SUPPORT.md): which MCP capabilities each supported agent implements, with the date it was last checked

## License

[MIT](LICENSE)
