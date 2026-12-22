# AGENTS.md

This repository is the plugin distribution repo for Browse AI across Claude Code, Cursor, Codex, GitHub Copilot, Gemini CLI, Grok Build, Kimi Code, Antigravity, and the vendor-neutral Open Plugin format (consumed by VS Code). It ships one MCP server (`https://mcp.browse.ai/mcp`) and no skills: the server's own instructions and tool descriptions tell the agent how to use it, so guidance for agents belongs in the server, not here. Everything in it is public once released.

## Layout

- `.claude-plugin/plugin.json`: Claude Code plugin manifest, plus the listing fields Anthropic's directory reads
- `.claude-plugin/marketplace.json`: makes the repo a marketplace for Claude Code, and for Codex and Copilot CLI, which also read this file
- `.agents/plugins/marketplace.json`: the Codex-native marketplace file
- `.cursor-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.github/plugin/plugin.json` (Copilot), `.grok-plugin/plugin.json`, `.kimi-plugin/plugin.json` (MCP server declared inline), `.antigravity-plugin/plugin.json`, `.plugin/plugin.json` (Open Plugin)
- `agents/<vendor>/`: one MCP config per vendor, because each one wants a different filename or shape. Copilot shares `agents/open-plugin/`
- `copilot/`: the plugin submitted to awesome-copilot, Copilot's built-in marketplace, in the Agent Plugins 1.0 format its intake checks require: `plugin.json` and `mcp.json` at the folder root, plus the README its website shows. The rest of the repository keeps serving Copilot CLI installs from `.plugin/plugin.json`
- `mcp_config.json`: the MCP config Antigravity loads from the plugin root. It uses `serverUrl`, and its server key is `mcp` because Antigravity prefixes the key with the plugin name
- `gemini-extension.json` and `BROWSE_AI.md`: the Gemini CLI extension and its context file
- `server.json`: the MCP Registry listing. `.github/workflows/publish-mcp-registry.yml` publishes it after each release
- `.claude/CLAUDE.md`: points Claude Code at this file. It lives under `.claude/` because a `CLAUDE.md` at the plugin root draws a validation warning
- `assets/logo.png`: the logo every manifest points at, except Antigravity's, which points at `assets/logo-padded.png`, the same artwork with the 10% transparent margin Antigravity asks for. `assets/logo-plate.png` puts it on an opaque violet plate, for forms that ask for a logo URL with a background, such as Cursor's publisher form
- `scripts/validate.mjs`: checks that all of the above agree
- `dist/claude/`: the folder submitted to Anthropic's plugin directory. `scripts/build-claude-directory.mjs` generates it from the Claude manifest, the Claude MCP config, the logo, the license and `scripts/claude-directory/README.md`. Never edit it by hand
- `dist/openai/`: the package uploaded, as a ZIP, to OpenAI's plugin directory, which lists plugins in ChatGPT and Codex. `scripts/build-openai-package.mjs` generates it from the Codex manifest, the Codex MCP config, the logo, the license and `scripts/openai-directory/openai.json`, which holds the listing, the review test cases and the OAuth settings. Never edit it by hand. Each release attaches it as `browse-ai-openai.zip`
- `scripts/test-install.mjs`: installs the plugin into one agent CLI from this checkout and checks that the CLI registered the MCP server. CI runs it for Claude Code, Codex, Gemini CLI, Copilot CLI (the repository and the `copilot/` folder), Grok Build and Antigravity. Cursor, Kimi Code and VS Code have no command that installs a plugin without a sign-in or a terminal UI, so they are not covered
- `MCP_CLIENT_SUPPORT.md`: which MCP capabilities each agent supports. It carries an "As of" date. Update the date and the sources whenever you change a cell

## Commands

```bash
node scripts/validate.mjs
```

```bash
claude plugin validate .
```

```bash
node scripts/build-claude-directory.mjs
```

Run this after changing the Claude manifest, the Claude MCP config or the logo. `scripts/validate.mjs` fails while `dist/claude/` is stale.

```bash
node scripts/build-openai-package.mjs
```

Run this after changing the Codex manifest, the Codex MCP config, the logo or `scripts/openai-directory/openai.json`. `scripts/validate.mjs` fails while `dist/openai/` is stale, or when the listing breaks a limit of OpenAI's review form.

Run all four before committing.

```bash
node scripts/test-install.mjs claude
```

Run this for a client (`claude`, `codex`, `gemini`, `copilot`, `copilot-folder`, `grok` or `antigravity`) after changing its manifest or MCP config. The CLI must be on your `PATH`. It uses a throwaway home directory, makes no model call and needs no sign-in.

## Editing rules

- Keep the plugin name `browse-ai` and the MCP server key `browse-ai`. Installed copies are keyed by them, so a rename needs a migration plan.
- Do not move `agents/`, the vendor manifest directories or the root `mcp_config.json`, and do not replace them with a symlink or submodule. Marketplace installs copy the plugin into a local cache, so anything outside the plugin root is lost.
- When a description, keyword or URL changes, change it in every manifest.
- Do not edit version numbers by hand. release-please bumps every manifest from `release-please-config.json`. A new file that carries a version must be added there and to `scripts/validate.mjs`.
- MCP configs send no custom headers. The server identifies the client from its OAuth client and its `initialize` request.
- Use Conventional Commits. `feat:` and `fix:` produce a release; `docs:`, `chore:` and `ci:` do not.

## Vendor quirks

Each of these was found by running the client, and each cost a failed install or a silently missing header.

| Client | Quirk |
| --- | --- |
| Codex | Reads request headers from `http_headers`. It ignores `headers` without a warning |
| Gemini CLI | Wants `url` with `"type": "http"`. `httpUrl` still loads but is deprecated |
| Antigravity | Loads `mcp_config.json` from the plugin root, with `serverUrl` and the server key `mcp`. `agy plugin validate --strict` warns that `AGENTS.md` is not loaded as a rule, which is intended |
| Copilot CLI | Reads `.plugin/plugin.json` before `.github/plugin/plugin.json`, so both manifests point at `agents/open-plugin/.mcp.json` |
| awesome-copilot | Its intake checks want an Agent Plugins 1.0 `plugin.json` and `mcp.json` at the plugin root, with no fields outside that spec, and refuse `.mcp.json`. A root `plugin.json` would also take precedence over `.plugin/plugin.json` in Copilot CLI, so the submitted plugin lives in `copilot/` |
| MCP Registry | Domain proof for `ai.browse/*` uses a TXT record on the apex of `browse.ai`. The `.well-known` file method does not follow redirects, and `browse.ai` redirects to `www.browse.ai` |
| Claude Code | `claude plugin marketplace add` takes an absolute path or one that starts with `./`. A bare `.` is rejected |
| Anthropic's directory | It scans every file in the submitted folder and refuses `CLAUDE.md` and `AGENTS.md` files, scripts that read environment variables, and workflow files that download and run code. That is why it gets `dist/claude/` and not the repository root. It wants the icon at `.claude-plugin/icon.png` |
| OpenAI's plugin directory | It takes a ZIP with one plugin root, reads the MCP server only from a root `mcp.json` (or `.mcp.json`), and refuses API keys, headers and reviewer credentials in the package. That is why it gets `dist/openai/`. Reviewer credentials go in the dashboard |
| Cursor, Kimi Code, VS Code | No command installs a plugin without a sign-in or a terminal UI, so `scripts/test-install.mjs` cannot cover them |

## Adding or changing a vendor

Read that vendor's own plugin documentation first, and do not infer the format from community examples.

- Claude Code: https://code.claude.com/docs/en/plugins-reference and https://code.claude.com/docs/en/plugin-marketplaces
- Cursor: https://cursor.com/docs/plugins and the schemas in https://github.com/cursor/plugins/tree/main/schemas
- Codex: https://developers.openai.com/codex/plugins/build and the examples in https://github.com/openai/plugins
- GitHub Copilot: https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-plugin-reference
- Gemini CLI: https://geminicli.com/docs/extensions/reference/
- Grok Build: https://docs.x.ai/build/features/skills-plugins-marketplaces
- Kimi Code: https://www.kimi.com/code/docs/en/kimi-code-cli/customization/plugins.html
- Antigravity: https://antigravity.google/docs/plugins/
- Open Plugin: https://open-plugins.com/
- MCP Registry: https://github.com/modelcontextprotocol/registry/tree/main/docs
- `plugins` CLI: https://github.com/vercel-labs/plugins

Then:

1. Add only the adapter files that vendor requires, around the existing layout. Reuse `assets/`.
2. Keep the manifest thin: vendor metadata and a pointer to the vendor's MCP config.
3. Add the manifest's `version` to `release-please-config.json`, and the files to `scripts/validate.mjs` and to the archive in `.github/workflows/release.yml`.
4. Add the vendor to the tables in `README.md` and `PUBLISHING.md`.
