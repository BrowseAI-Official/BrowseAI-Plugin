#!/usr/bin/env node
// Installs this plugin into one agent CLI from the local checkout, the way a
// user would, then asks that CLI what it registered. No dependencies, no model
// call, no sign-in, no secrets.
//
//   node scripts/test-install.mjs <claude|codex|gemini|copilot|grok|antigravity>
//
// The CLI must already be on PATH. It runs with a throwaway HOME and a scrubbed
// environment, so it neither reads nor changes your real configuration.
//
// Last run against: Claude Code 2.1.341, Codex CLI 0.175.0, Gemini CLI 0.73.0,
// GitHub Copilot CLI 1.0.124, Grok Build 1.0.106, Antigravity CLI 1.5.27.

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = "browse-ai";
const MARKETPLACE = "browse-ai";
const MCP_SERVER = "browse-ai";
const MCP_URL = "https://mcp.browse.ai/mcp";
// Listed here, not read from skills/, so a skill that goes missing fails the check.
const SKILLS = ["browse-ai", "qa-scraped-data", "scrape", "scrape-dataset"];

// Each client lists the commands that install the plugin and a `read` that
// returns what the client then reports: { installed, skills, mcpUrl }.
// Every command comes from the vendor's documentation or the CLI's own --help.
const clients = {
  claude: {
    install: [
      ["claude", "plugin", "marketplace", "add", root],
      ["claude", "plugin", "install", `${PLUGIN}@${MARKETPLACE}`],
    ],
    read() {
      const plugin = json("claude", "plugin", "list", "--json").find((p) => p.id === `${PLUGIN}@${MARKETPLACE}`);
      // `plugin details` has no --json; its inventory line reads "Skills (4)  a, b, c, d".
      const details = run("claude", "plugin", "details", `${PLUGIN}@${MARKETPLACE}`);
      return {
        installed: plugin?.enabled === true,
        skills: /^\s*Skills \(\d+\)\s+(.+)$/m.exec(details)?.[1].split(/,\s*/) ?? [],
        mcpUrl: plugin?.mcpServers?.[MCP_SERVER]?.url,
      };
    },
  },

  codex: {
    install: [
      ["codex", "plugin", "marketplace", "add", root],
      ["codex", "plugin", "add", `${PLUGIN}@${MARKETPLACE}`],
    ],
    read() {
      const plugin = json("codex", "plugin", "list", "--json").installed.find((p) => p.name === PLUGIN);
      const server = json("codex", "mcp", "list", "--json").find((s) => s.name === MCP_SERVER);
      // Codex has no skill listing command. This prints the context a session
      // would start with, where plugin skills appear as "<plugin>:<skill>".
      const context = run("codex", "debug", "prompt-input");
      return {
        installed: plugin?.installed === true && plugin.enabled === true,
        skills: SKILLS.filter((skill) => context.includes(`${PLUGIN}:${skill}:`)),
        mcpUrl: server?.transport?.url,
      };
    },
  },

  gemini: {
    // The documented way to answer the folder trust prompt without a terminal.
    env: { GEMINI_CLI_TRUST_WORKSPACE: "true" },
    install: [["gemini", "extensions", "install", root, "--consent", "--skip-settings"]],
    read() {
      const extension = json("gemini", "extensions", "list", "--output-format", "json").find((e) => e.name === PLUGIN);
      const server = extension?.mcpServers?.[MCP_SERVER];
      return {
        installed: extension?.isActive === true,
        skills: (extension?.skills ?? []).map((skill) => skill.name),
        mcpUrl: server?.url ?? server?.httpUrl,
      };
    },
  },

  copilot: {
    install: [
      ["copilot", "plugin", "marketplace", "add", root],
      ["copilot", "plugin", "install", `${PLUGIN}@${MARKETPLACE}`],
    ],
    read() {
      const plugin = json("copilot", "plugin", "list", "--json").find((p) => p.name === PLUGIN);
      const skills = json("copilot", "skill", "list", "--json").filter((s) => s.source === "plugin" && s.enabled);
      const server = json("copilot", "mcp", "list", "--json").mcpServers?.[MCP_SERVER];
      return {
        installed: plugin?.enabled === true,
        skills: skills.map((skill) => skill.name),
        mcpUrl: server?.sourcePlugin === PLUGIN ? server.url : undefined,
      };
    },
  },

  grok: {
    install: [["grok", "plugin", "install", root, "--trust"]],
    read() {
      const config = json("grok", "inspect", "--json");
      const plugin = config.plugins.find((p) => p.name === PLUGIN);
      const fromPlugin = (item) => item.source?.plugin_name === PLUGIN;
      return {
        installed: plugin?.enabled === true && plugin.trusted === true,
        skills: config.skills.filter(fromPlugin).map((skill) => skill.name),
        mcpUrl: config.mcpServers.find((s) => s.name === MCP_SERVER && fromPlugin(s))?.target,
      };
    },
  },

  antigravity: {
    install: [["agy", "plugin", "install", root]],
    read() {
      const plugin = json("agy", "plugin", "list", "--json").find((p) => p.name === PLUGIN);
      // Antigravity prefixes a plugin's server key with the plugin name, so the
      // key in mcp_config.json is "mcp". The CLI lists the key but not the URL,
      // which is read from the copy the CLI installed.
      const key = "mcp";
      const registered = plugin?.mcpServers?.includes(key);
      const config = registered ? JSON.parse(readFileSync(join(plugin.path, "mcp_config.json"), "utf8")) : {};
      return {
        installed: plugin?.enabled === true,
        skills: plugin?.skills ?? [],
        mcpUrl: config.mcpServers?.[key]?.serverUrl,
      };
    },
  },
};

const name = process.argv[2];
const client = clients[name];
if (!client) {
  console.error(`Usage: node scripts/test-install.mjs <${Object.keys(clients).join("|")}>`);
  process.exit(2);
}

// A throwaway HOME, an empty working directory, and only the variables a CLI
// needs to start and reach the network. Tokens and API keys are left behind.
const home = mkdtempSync(join(tmpdir(), `browse-ai-install-${name}-`));
const cwd = join(home, "work");
mkdirSync(cwd);
const passThrough = /^(PATH|LANG|LC_\w+|TERM|CI|https?_proxy|no_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|SSL_CERT_DIR)$/i;
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => passThrough.test(key))),
  HOME: home,
  ...client.env,
};

let failed = false;
function check(ok, label, detail) {
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${label}${!ok && detail ? `\n${detail}` : ""}`);
  return ok;
}

// Runs one command and returns its stdout. A non-zero exit is a failed
// assertion and stops the run, because nothing after it would mean anything.
function run(...command) {
  const shown = command.join(" ").replaceAll(root, ".");
  const result = spawnSync(command[0], command.slice(1), {
    cwd,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = [result.error?.message, result.stdout, result.stderr].filter(Boolean).join("\n").trim();
  if (!check(result.status === 0, `\`${shown}\` exits 0`, output)) throw new Error("stopped");
  // Gemini CLI prints `extensions list` on stderr, JSON included.
  return result.stdout.trim() ? result.stdout : result.stderr;
}

function json(...command) {
  const stdout = run(...command);
  try {
    return JSON.parse(stdout);
  } catch {
    check(false, `\`${command.join(" ")}\` prints JSON`, stdout);
    throw new Error("stopped");
  }
}

try {
  console.log(`INFO ${name}: ${run(client.install[0][0], "--version").trim().split("\n")[0]}`);
  for (const command of client.install) run(...command);

  const state = client.read();
  check(state.installed, `plugin ${PLUGIN} is installed and enabled`);
  for (const skill of SKILLS) {
    check(state.skills.includes(skill), `skill ${skill} is registered`, `registered: ${state.skills.join(", ") || "none"}`);
  }
  check(state.mcpUrl === MCP_URL, `MCP server ${MCP_SERVER} is registered at ${MCP_URL}`, `found: ${state.mcpUrl}`);
} catch (error) {
  if (error.message !== "stopped") check(false, "the client's output has the expected shape", error.stack);
} finally {
  rmSync(home, { recursive: true, force: true });
}

console.log(failed ? `\n${name}: FAILED` : `\n${name}: all checks passed`);
process.exit(failed ? 1 : 0);
