# AGENTS.md

This repository is the plugin distribution repo for Browse AI across Claude Code, Cursor, Codex, GitHub Copilot, Gemini CLI, Grok Build, Kimi Code, Antigravity, and the vendor-neutral Open Plugin format (consumed by VS Code). It ships one MCP server (`https://mcp.browse.ai/mcp`) and a shared set of skills. Everything in it is public once released.

## Layout

- `.claude-plugin/plugin.json`: Claude Code plugin manifest, plus the listing fields Anthropic's directory reads
- `.claude-plugin/marketplace.json`: makes the repo a marketplace for Claude Code, and for Codex and Copilot CLI, which also read this file
- `.agents/plugins/marketplace.json`: the Codex-native marketplace file
- `.cursor-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.github/plugin/plugin.json` (Copilot), `.grok-plugin/plugin.json`, `.kimi-plugin/plugin.json` (MCP server declared inline), `.antigravity-plugin/plugin.json`, `.plugin/plugin.json` (Open Plugin)
- `agents/<vendor>/`: one MCP config per vendor, because each one wants a different filename or shape. Copilot shares `agents/open-plugin/`
- `mcp_config.json`: the MCP config Antigravity loads from the plugin root. It uses `serverUrl`, and its server key is `mcp` because Antigravity prefixes the key with the plugin name
- `gemini-extension.json` and `BROWSE_AI.md`: the Gemini CLI extension and its context file
- `server.json`: the MCP Registry listing
- `skills/`: the real skill files every surface loads
- `.claude/CLAUDE.md`: points Claude Code at this file. It lives under `.claude/` because a `CLAUDE.md` at the plugin root draws a validation warning
- `assets/logo.png`: the logo every manifest points at
- `scripts/validate.mjs`: checks that all of the above agree
- `dist/claude/`: the folder submitted to Anthropic's plugin directory. `scripts/build-claude-directory.mjs` generates it from the Claude manifest, the Claude MCP config, `skills/` (without tests), the logo, the license and `scripts/claude-directory/README.md`. Never edit it by hand
- `scripts/test-install.mjs`: installs the plugin into one agent CLI from this checkout and checks that the CLI registered the skills and the MCP server. CI runs it for Claude Code, Codex, Gemini CLI, Copilot CLI, Grok Build and Antigravity. Cursor, Kimi Code and VS Code have no command that installs a plugin without a sign-in or a terminal UI, so they are not covered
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

Run this after changing a skill, the Claude manifest, the Claude MCP config or the logo. `scripts/validate.mjs` fails while `dist/claude/` is stale.

Run all three before committing. `node scripts/validate.mjs --strict` also fails on warnings and is what to run before a marketplace submission.

```bash
node scripts/test-install.mjs claude
```

Run this for a client (`claude`, `codex`, `gemini`, `copilot`, `grok` or `antigravity`) after changing its manifest or MCP config. The CLI must be on your `PATH`. It uses a throwaway home directory, makes no model call and needs no sign-in.

## Editing rules

- Keep the plugin name `browse-ai` and the MCP server key `browse-ai`. Installed copies are keyed by them, so a rename needs a migration plan.
- Do not move `skills/`, `agents/`, the vendor manifest directories or the root `mcp_config.json`, and do not replace `skills/` with a symlink or submodule. Marketplace installs copy the plugin into a local cache, so anything outside the plugin root is lost.
- When a description, keyword or URL changes, change it in every manifest.
- Skill names are an interface. People type them, and other plugins and documents refer to this plugin's skills by name and quote their section headings. Renaming, merging or removing a skill is a breaking change: list the old and new names in the pull request description, and keep headings stable where you can.
- Do not edit version numbers by hand. release-please bumps every manifest and every `X-Source-Version` header from `release-please-config.json`. A new file that carries a version must be added there and to `scripts/validate.mjs`.
- Every MCP config sends `X-Source-Name` (which surface the install came from) and `X-Source-Version`. Keep one distinct source name per MCP config, and never declare a name that no install can send.
- Use Conventional Commits. `feat:` and `fix:` produce a release; `docs:`, `chore:` and `ci:` do not.

## Vendor quirks

Each of these was found by running the client, and each cost a failed install or a silently missing header.

| Client | Quirk |
| --- | --- |
| Codex | Reads request headers from `http_headers`. It ignores `headers` without a warning |
| Gemini CLI | Wants `url` with `"type": "http"`. `httpUrl` still loads but is deprecated |
| Antigravity | Loads `mcp_config.json` from the plugin root, with `serverUrl` and the server key `mcp`. `agy plugin validate --strict` warns that `AGENTS.md` is not loaded as a rule, which is intended |
| Copilot CLI | Reads `.plugin/plugin.json` before `.github/plugin/plugin.json`, so both manifests point at `agents/open-plugin/.mcp.json` and Copilot installs send the `open-plugin` source name |
| Claude Code | `claude plugin marketplace add` takes an absolute path or one that starts with `./`. A bare `.` is rejected |
| Anthropic's directory | It scans every file in the submitted folder and refuses `CLAUDE.md` and `AGENTS.md` files, scripts that read environment variables, and workflow files that download and run code. That is why it gets `dist/claude/` and not the repository root. It wants the icon at `.claude-plugin/icon.png` |
| Cursor, Kimi Code, VS Code | No command installs a plugin without a sign-in or a terminal UI, so `scripts/test-install.mjs` cannot cover them |

## Writing skills

The reader is a customer's coding agent connected to the customer's own Browse AI workspace. It has the `browseai_*` MCP tools and nothing else.

- Name tools by their bare name (`browseai_query`). Hosts add their own prefixes.
- Only describe what the MCP tools can do. Nothing about internal APIs, staff roles, internal repositories or how Browse AI's own teams work, and no customer or account names. `scripts/validate.mjs` rejects the common markers, but it is a backstop and not a review.
- Any step that visits a website, spends credits, creates something scheduled or sends data to an integration tells the user what it will do and cost, and waits for a yes.
- Frontmatter is `name` (the directory name) and `description` (what it does and when to use it, 1024 characters at most). Keep `SKILL.md` under 500 lines and put detail in `references/`.
- Refer to another skill by name, not by relative path. Some hosts install skills one at a time.
- Scripts are dependency-free Node. Tests sit next to them as `*.test.ts` or `*.test.mjs` and run with `node --test`.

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

1. Add only the adapter files that vendor requires, around the existing layout. Reuse `skills/` and `assets/`.
2. Keep the manifest thin: vendor metadata, a pointer to `skills/`, a pointer to the vendor's MCP config.
3. Add the manifest's `version` and any `X-Source-Version` header to `release-please-config.json`, and the files to `scripts/validate.mjs` and to the archive in `.github/workflows/release.yml`.
4. Add the vendor to the tables in `README.md` and `PUBLISHING.md`.
