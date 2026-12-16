# MCP client support

**As of 2026-12-07.** Which parts of the Model Context Protocol each agent this plugin targets supports, measured against the current specification revision, [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28), and the [official extensions](https://modelcontextprotocol.io/extensions/overview).

Clients change quickly. Each cell comes from the vendor's own documentation, changelog or source code, listed under [Sources](#sources). Re-check a cell before relying on it, and update the date above when you edit the tables.

## How to read the tables

| Value | Meaning |
|---|---|
| Yes | The vendor documents it, or the client's source implements it |
| Partial | Supported with a limit. The note says which |
| No | The vendor says it is not supported, or the client's source has no handling for it |
| ? | No primary source found either way |

A number in brackets points to a line under [Notes](#notes).

## Server features

What a server can offer, and whether the client uses it.

| Capability | Claude Code | Cursor | Codex | Copilot CLI | VS Code | Gemini CLI | Grok Build | Kimi Code | Antigravity |
|---|---|---|---|---|---|---|---|---|---|
| Tools | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Resources | Yes | Yes | Yes [1] | Partial [2] | Partial [3] | Yes | Partial [4] | No | Yes [1] |
| Prompts | Yes | Yes | No | Partial [2] | No [3] | Yes | ? [5] | No | ? |
| Server instructions | Yes [6] | ? | Yes | Yes [7] | ? [3] | Yes | Yes | No | ? |
| Structured tool output | Partial [8] | ? | Yes | Yes | ? [3] | Partial [8] | Yes | Yes | ? |
| List-changed notifications | Yes | ? | Partial [9] | Yes | ? [3] | Yes | Yes [10] | Yes [10] | ? |
| Progress notifications | Yes | ? | Partial [11] | Yes | ? [3] | Yes | No | No | Yes |

## Client features

What a server can ask the client to do. Sampling and Roots are deprecated in 2026-07-28 and are listed for completeness.

| Capability | Claude Code | Cursor | Codex | Copilot CLI | VS Code | Gemini CLI | Grok Build | Kimi Code | Antigravity |
|---|---|---|---|---|---|---|---|---|---|
| Elicitation, form mode | Yes | Yes | Yes | Yes | Yes | No | Yes | No | Yes |
| Elicitation, URL mode | Partial [12] | ? | Yes | ? [13] | Yes | No | Yes | No | ? |
| Sampling (deprecated) | ? | ? | No | Yes | Yes | No | No | No | ? |
| Roots (deprecated) | Yes | Yes | No | ? | ? [3] | Yes | No [5] | No | ? |

## Extensions

Tasks was part of the core protocol in 2025-11-25 as an experimental feature and became an extension in 2026-07-28. The cells below come from vendor sources, like the rest of this file. The MCP project also keeps its own [extension support matrix](https://modelcontextprotocol.io/extensions/client-matrix), last edited on 2026-12-06. It is maintained by the community through pull requests and covers only Claude Code, Cursor, VS Code and ChatGPT from this list, so it was used as a cross-check and not as the source. Where a vendor source and that matrix both exist, they agree. The one statement here that rests on it alone is the ChatGPT line in note 16.

| Extension | Claude Code | Cursor | Codex | Copilot CLI | VS Code | Gemini CLI | Grok Build | Kimi Code | Antigravity |
|---|---|---|---|---|---|---|---|---|---|
| Tasks | Yes [14] | ? | No | Partial [15] | ? [3] | No | No | No | ? |
| MCP Apps | No | Yes | Partial [16] | ? | Yes [17] | No | Partial [18] | No | Partial [19] |
| Skills over MCP | Yes | ? | ? [16] | ? | Yes | No | No | No | ? |
| Events | ? | ? | No [16] | ? | ? | No | No | No | ? |

## Transport, authorization and protocol revision

Dynamic Client Registration is deprecated in 2026-07-28 in favour of Client ID Metadata Documents. The HTTP+SSE transport has been deprecated since 2025-03-26.

| Capability | Claude Code | Cursor | Codex | Copilot CLI | VS Code | Gemini CLI | Grok Build | Kimi Code | Antigravity |
|---|---|---|---|---|---|---|---|---|---|
| Streamable HTTP | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| HTTP+SSE (deprecated) | Yes | Yes | No | Yes | Yes | Yes | No | Yes | No |
| OAuth with Dynamic Client Registration | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| OAuth with Client ID Metadata Documents | Yes | ? | Yes | Yes | Yes | No | No | No | Yes |
| Speaks revision 2026-07-28 | Yes [20] | ? [21] | No [22] | Yes | Yes [25] | No [23] | Yes [24] | No [23] | ? [21] |

## Limits a server should know about

| Client | Tool name | Tool output | Default tool-call timeout | Tool count |
|---|---|---|---|---|
| Claude Code | `mcp__<server>__<tool>` up to 128 characters | 25,000 tokens by default. Over 50,000 characters is saved to a file | 5 minutes idle for remote servers. Calls move to the background after 2 minutes | No fixed cap. Tool definitions load on demand |
| Cursor | Not documented | Not documented | Not documented | Not documented |
| Codex | 128 characters including the namespace, then shortened with a hash | No MCP-specific cap found | 300 seconds | First 2,048 tools from `tools/list` |
| Copilot CLI | ? | ? | 30 seconds in the CLI reference, 180 seconds in the changelog | Tool search defers definitions above about 30 tools |
| VS Code | ? | ? | ? | 128 tools per request in the older Local harness [3] |
| Gemini CLI | `mcp_<server>_<tool>` is cut to 63 characters | Text over 40,000 characters is truncated | 10 minutes | None documented |
| Grok Build | `<server>__<tool>` up to 256 characters. Names with dots or colons are skipped | 20,000 bytes | 100 minutes | None |
| Kimi Code | `mcp__<server>__<tool>` is capped at 64 characters with a hash suffix | ? | 60 seconds | None |
| Antigravity | 64 characters including the `mcp_<plugin>_<server>_` prefix | 10 KB inline for tools loaded on demand | 180 seconds | Not stated |

## What this means for this plugin

- **Tool names.** With this plugin's names, the prefix is 14 characters in Gemini CLI (`mcp_browse-ai_`), 16 in Kimi Code (`mcp__browse-ai__`) and 18 in Antigravity (`mcp_browse-ai_mcp_`). A tool name longer than 46 characters therefore goes over the limit in at least one of them. At the time of writing, the longest Browse AI tool names are 53 characters and five are over 46. Gemini CLI and Kimi Code shorten such names. Antigravity's `agy plugin validate` reports them, and they may not load there.
- **Asking before spending.** Elicitation is missing in Gemini CLI and Kimi Code, so the server's instructions have the agent ask in the conversation and do not depend on it.
- **Long work.** Only Claude Code documents full support for the Tasks extension, and default timeouts go as low as 30 to 60 seconds. A tool call that starts a robot should return quickly and let the agent read the result later.
- **Prompts and resources.** Codex, Kimi Code and VS Code's default harness do not surface MCP prompts, and resource support is uneven. The server's instructions and tool descriptions carry the workflows for that reason.
- **Server instructions.** Most clients pass them to the model. Claude Code reads the first 4,096 characters.
- **Authorization.** Every client can register dynamically. Five also support Client ID Metadata Documents, which is where the specification is heading, so the server should accept both.
- **Protocol revision.** Codex offers 2025-06-18 by default, and Gemini CLI and Kimi Code stop at 2025-11-25. The server has to keep answering the older handshake alongside 2026-07-28.

## Notes

1. The model reads resources through list and read tools. Whether a person can attach a resource by hand is not documented.
2. Resources and prompts are available to programs built on the Copilot SDK. Prompts are not sent to the model and have no slash command.
3. VS Code has two agent harnesses. The table shows the default one, Copilot, which shares its runtime with Copilot CLI. It reads resources only for MCP Apps and does not expose prompts. The older Local harness supports resources, prompts, instructions, roots, list-changed, progress, structured output and the 2025-11-25 core tasks. It is deprecated and scheduled for removal in February 2027.
4. Resource reads are exposed to hosts that embed Grok Build. No tool that lets the model read a resource was found in the published source.
5. xAI's documentation lists prompts and roots as supported. The published CLI source has no prompts handling and says roots are never advertised.
6. Truncated at 4,096 characters.
7. Loaded up front only for servers on an allowlist, unless `--allow-all-mcp-server-instructions` is set.
8. Claude Code reads `structuredContent`; how it treats `outputSchema` is not documented. Gemini CLI validates structured output but passes only the `content` blocks to the model.
9. Behind a development flag that is off by default. Without it the notification is only logged.
10. Grok Build handles tool and resource list changes. Kimi Code handles tool list changes only.
11. Received and logged, not shown.
12. Declared on 2026-07-28 connections and for servers the user configured (v2.1.287 and later). Connectors added through claude.ai on older revisions get form mode only.
13. VS Code's guide says the shared runtime supports URL mode. The Copilot SDK reference says only form mode.
14. On 2026-07-28 connections, from v2.1.304.
15. Experimental. A tool that requires task support runs as a background agent.
16. Codex forwards MCP Apps only behind a development flag that is off by default. ChatGPT, which shares OpenAI's plugin directory with Codex, supports MCP Apps, part of Skills over MCP, and Events by webhook, according to the official matrix.
17. Labelled experimental in the Copilot harness.
18. Advertises the extension and forwards the UI resource to an embedding host. The terminal UI does not render it.
19. The Antigravity desktop app renders MCP Apps from v2.34.0. The CLI and IDE do not.
20. The default since v2.1.274. Older revisions are still spoken to servers that need them.
21. No revision is named. Cursor's 3.30 release notes say servers that support only the stateless handshake now connect, and Antigravity's CLI changelog mentions stateless HTTP servers.
22. Offers 2025-06-18. Support for 2026-07-28 is behind a development flag that is off by default.
23. Derived from the bundled MCP SDK, whose latest revision is 2025-11-25. The vendor states nothing.
24. Over HTTP, with a fallback to 2025-11-25. Stdio servers get 2025-11-25.
25. From the Copilot CLI changelog, which says 2026-07-28 support shipped to the IDE clients in the same release. The Local harness speaks 2025-11-25.

## Sources

Read directly on 2026-12-07 unless marked otherwise.

| Client | Source |
|---|---|
| Claude Code | [MCP documentation](https://code.claude.com/docs/en/mcp) and [changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) |
| Cursor | [MCP documentation](https://cursor.com/docs/context/mcp) and [changelog](https://cursor.com/changelog). Read through search results only, so treat every Cursor cell as less certain than the rest |
| Codex | Source in [openai/codex](https://github.com/openai/codex), under `codex-rs/` (`rmcp-client`, `codex-mcp`, `core`, `features`) |
| Copilot CLI | [Changelog](https://github.com/github/copilot-cli/blob/main/changelog.md) and the CLI command reference and Copilot SDK pages in [github/docs](https://github.com/github/docs) |
| VS Code | [microsoft/vscode-docs](https://github.com/microsoft/vscode-docs): `api/extension-guides/ai/mcp.md`, `docs/agents/reference/mcp-configuration.md` and the release notes |
| Gemini CLI | [google-gemini/gemini-cli](https://github.com/google-gemini/gemini-cli): `docs/tools/mcp-server.md` and `packages/core/src/tools/mcp-client.ts` |
| Grok Build | Published source in [xai-org/grok-build](https://github.com/xai-org/grok-build) (v1.0.45, a snapshot from 2026-09-29). xAI's hosted documentation was read through search results only |
| Kimi Code | [MoonshotAI/kimi-code](https://github.com/MoonshotAI/kimi-code): `docs/en/customization/mcp.md` and `packages/agent-core-v2/src/mcpCore/` |
| Antigravity | CLI changelog in [google-antigravity/antigravity-cli](https://github.com/google-antigravity/antigravity-cli/blob/main/CHANGELOG.md). The [MCP](https://antigravity.google/docs/mcp/) and [MCP Apps](https://antigravity.google/docs/mcp-apps/) pages were read through search results only |
| Specification | [Key changes in 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog), [deprecated features](https://modelcontextprotocol.io/specification/2026-07-28/deprecated) and the [extension support matrix](https://modelcontextprotocol.io/extensions/client-matrix) |
