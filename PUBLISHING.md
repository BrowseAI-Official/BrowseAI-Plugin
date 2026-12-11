# Publishing

What has to happen before and during submission to each marketplace. The repository already holds every file the marketplaces read; what is left is decisions, assets and the submissions themselves.

## Before the first submission

- [x] **Logo.** `assets/logo.png` is the 512 by 512 icon the MCP server itself advertises. To change it, replace the file and keep it a square PNG at the same path; every manifest picks it up.
- [ ] **Confirm the license.** The repository ships MIT with "Browse AI" as the copyright holder. Change `LICENSE` and the `license` field in every manifest if legal wants something else.
- [x] **Listing URLs.** Checked against the live site on 2026-12-09: `https://www.browse.ai` (homepage), `https://help.browse.ai` (docs and support), `https://www.browse.ai/legal/privacy` (privacy policy) and `https://www.browse.ai/legal/terms` (terms of service). The older `/about/privacy` and `/about/terms` paths redirect to these.
- [ ] **Test the MCP server from each client.** Sign-in relies on the client discovering OAuth from `https://mcp.browse.ai/mcp` and registering itself. Run the "Test in a real agent" steps in [CONTRIBUTING.md](CONTRIBUTING.md) at least in Claude Code, Cursor, Codex and Gemini CLI.
- [ ] **Decide what to do with the source headers.** Every MCP config sends `X-Source-Name` and `X-Source-Version` so the server can tell which marketplace an install came from. Log them server-side, or remove them from the configs and from `release-please-config.json`.
- [ ] **Review the skills.** Read `build-robot`, `build-table` and `qa-data` as a customer would. Every tool, read and field they name was checked on 2026-12-09 against what a workspace member can reach through the MCP server; check again whenever that access changes.
- [ ] **Make the repository public.** Every install path below clones it. Check the full git history first, because history becomes public too.
- [ ] **Let the release workflow open pull requests.** In the repository's Settings, under Actions, General, Workflow permissions, tick "Allow GitHub Actions to create and approve pull requests". release-please cannot open its release pull request without it.
- [ ] **Cut 0.1.0.** Merge to `main`, then merge the release pull request that release-please opens.

## Marketplaces

| Marketplace | What it reads | How to get listed |
|---|---|---|
| Claude Code (this repo as a marketplace) | `.claude-plugin/marketplace.json`, `.claude-plugin/plugin.json` | Nothing to submit. Works as soon as the repository is public |
| Anthropic's directory (claude.ai, Cowork, Claude Code) | `.claude-plugin/plugin.json`, including `icon` and the four listing URLs | Run `claude plugin validate . --profile directory`, then submit at https://claude.ai/directory/manage. Needs a paid claude.ai plan. Submit the MCP server as a connector in the same portal |
| Codex (this repo as a marketplace) | `.agents/plugins/marketplace.json`, `.codex-plugin/plugin.json` | Nothing to submit. `codex plugin marketplace add BrowseAI-Official/BrowseAI-Plugin` |
| Codex plugin directory | `.codex-plugin/plugin.json`, mainly its `interface` block | Follow https://developers.openai.com/codex/plugins/build. If Browse AI also ships a ChatGPT app, replace `mcpServers` with an `apps` file that holds the app id |
| Cursor Marketplace | `.cursor-plugin/plugin.json` | Send the repository link to the Cursor team as described in https://github.com/cursor/plugin-template#submission-checklist |
| GitHub Copilot CLI | `.plugin/plugin.json` first, then `.github/plugin/plugin.json` | Nothing to submit for `copilot plugin marketplace add BrowseAI-Official/BrowseAI-Plugin` followed by `copilot plugin install browse-ai@browse-ai`. To appear in a default marketplace, open a pull request against https://github.com/github/awesome-copilot |
| Gemini CLI extension gallery | `gemini-extension.json` at the repository root | Add the `gemini-cli-extension` topic to the repository. The gallery crawls tagged public repositories daily |
| MCP Registry (feeds the VS Code and GitHub MCP galleries) | `server.json` | See [MCP Registry](#mcp-registry) below |
| VS Code and other Open Plugin hosts | `.plugin/plugin.json` | `npx plugins add BrowseAI-Official/BrowseAI-Plugin` |
| Grok Build | `.grok-plugin/plugin.json` | `npx plugins add`, or `grok plugin install` |
| Kimi Code | `.kimi-plugin/plugin.json` | `npx plugins add` |
| Antigravity | `.antigravity-plugin/plugin.json`, `mcp_config.json` | Marketplace listing goes through Google. The manifest already has the fields its publishing guide requires (`displayName`, `logo`, `suggestedPrompts`, `version`, `author`) |
| skills.sh and other skill installers | `skills/*/SKILL.md` | Nothing to submit. `npx skills add BrowseAI-Official/BrowseAI-Plugin` |
| Other MCP directories (Smithery, Glama, PulseMCP and similar) | The server URL | Submit `https://mcp.browse.ai/mcp` through each site. Several import from the MCP Registry |

## MCP Registry

`server.json` names the server `ai.browse/browse-ai`, which ties it to the `browse.ai` domain. Publishing under that name needs proof of domain ownership:

1. Install [`mcp-publisher`](https://github.com/modelcontextprotocol/registry/tree/main/docs).
2. Generate a key pair and either add the TXT record it prints to the apex of `browse.ai`, or host the `mcp-registry-auth` file at `https://browse.ai/.well-known/mcp-registry-auth`.
3. Log in with `mcp-publisher login dns --domain browse.ai` (or `login http`), then run `mcp-publisher publish` from the repository root.

To skip DNS, rename the server to `io.github.browseai-official/browse-ai` in `server.json` and log in with `mcp-publisher login github`. The domain-based name is the better listing because it matches the server's URL.

The registry rejects a version it has already seen, so publish once per release, after release-please has bumped `server.json`.

## After each release

- Installs that track this repository (Claude Code, Codex, Copilot CLI, Gemini CLI, `plugins`) pick up the new version on their next update.
- Anthropic's directory and the Cursor Marketplace review versions, so submit or confirm the new one there.
- Publish the new `server.json` to the MCP Registry.

## Install sources

Each surface identifies itself to the MCP server with `X-Source-Name`:

| Surface | `X-Source-Name` |
|---|---|
| Claude Code | `claude-code-plugin` |
| Cursor | `cursor-plugin` |
| Codex | `codex-plugin` |
| Gemini CLI | `gemini-extension` |
| GitHub Copilot, VS Code and other Open Plugin hosts | `open-plugin` |
| Grok Build | `grok-plugin` |
| Kimi Code | `kimi-plugin` |
| Antigravity | `antigravity-plugin` |
