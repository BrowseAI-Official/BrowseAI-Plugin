# Contributing

Read [AGENTS.md](AGENTS.md) first. It has the repository layout and the rules for manifests and skills.

## Check your change

```bash
node scripts/validate.mjs
```

```bash
claude plugin validate .
```

```bash
node scripts/build-claude-directory.mjs
```

The first command checks that every manifest, MCP config and skill agrees with the others and that skill links resolve. The second validates the Claude Code plugin and marketplace manifests. The third regenerates `dist/claude/`, the folder submitted to Anthropic's plugin directory. Run it after changing a skill, the Claude manifest, the Claude MCP config or the logo, and commit the result. The first command fails while that folder is stale. CI runs the first two on every pull request, along with the tests for skill scripts:

```bash
node --test skills/**/*.test.ts
```

Skill scripts and their tests are TypeScript that Node runs directly, so use Node 22.18 or later.

CI also installs the plugin into Claude Code, Codex, Gemini CLI, Copilot CLI, Grok Build and Antigravity from the checkout and checks that each one registered the four skills and the MCP server. To run that for one client whose CLI is on your `PATH`:

```bash
node scripts/test-install.mjs claude
```

It uses a throwaway home directory, makes no model call and needs no sign-in.

## Test in a real agent

Test on each surface you changed, from a checkout of this repository.

| Agent | Load the local copy |
|---|---|
| Claude Code | `claude --plugin-dir .` |
| Codex | `codex plugin marketplace add .`, then `codex plugin add browse-ai@browse-ai` |
| GitHub Copilot CLI | `copilot plugin marketplace add .`, then `copilot plugin install browse-ai@browse-ai` |
| Gemini CLI | `gemini extensions link .` |
| Cursor | [Test plugins locally](https://cursor.com/docs/plugins#test-plugins-locally) |
| Antigravity | `agy plugin validate . && agy plugin install .` |
| Grok Build | `grok plugin validate .` |

In each one, confirm that the four skills are listed, that the `browse-ai` MCP server connects and asks you to sign in, and that a read such as "list my Browse AI workspaces" works.

## Releases

[release-please](https://github.com/googleapis/release-please) manages releases through `.github/workflows/release.yml`. It runs on every push to `main` and opens or updates a release pull request based on [Conventional Commits](https://www.conventionalcommits.org/):

| Commit type | Release effect |
|---|---|
| `feat:` | Patch bump while the version is below 1.0, minor after |
| `fix:` | Patch bump |
| `feat!:` or a `BREAKING CHANGE` footer | Minor bump while below 1.0, major after |
| `docs:`, `chore:`, `refactor:`, `ci:` and the rest | No release |

Merging the release pull request creates the tag and GitHub release, and the workflow attaches `browse-ai-plugin.tar.gz`. Version numbers in every manifest and every `X-Source-Version` header are bumped for you. Do not edit them, or `.release-please-manifest.json`, by hand.

A release updates everyone who installed from this repository. Marketplaces that review each version (see [PUBLISHING.md](PUBLISHING.md)) need the new version submitted or approved separately.
