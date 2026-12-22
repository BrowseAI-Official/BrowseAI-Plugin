#!/usr/bin/env node
// Checks that every vendor manifest and MCP config in this repo agrees
// with the others. No dependencies; run with `node scripts/validate.mjs`.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { OUTPUT_DIRECTORY, findStaleFiles } from "./build-claude-directory.mjs";
import {
  OUTPUT_DIRECTORY as OPENAI_OUTPUT_DIRECTORY,
  findListingProblems as findOpenAiListingProblems,
  findStaleFiles as findStaleOpenAiFiles,
} from "./build-openai-package.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const PLUGIN_NAME = "browse-ai";
const MCP_URL = "https://mcp.browse.ai/mcp";

const errors = [];
const error = (file, message) => errors.push(`${file}: ${message}`);

function readJson(file) {
  const full = join(root, file);
  if (!existsSync(full)) {
    error(file, "missing");
    return null;
  }
  try {
    return JSON.parse(readFileSync(full, "utf8"));
  } catch (e) {
    error(file, `invalid JSON (${e.message})`);
    return null;
  }
}

// Every manifest that carries the plugin name and version.
const manifests = [
  ".claude-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ".cursor-plugin/plugin.json",
  ".github/plugin/plugin.json",
  ".grok-plugin/plugin.json",
  ".kimi-plugin/plugin.json",
  ".antigravity-plugin/plugin.json",
  ".plugin/plugin.json",
  "copilot/plugin.json",
  "dist/openai/plugin.json",
  "gemini-extension.json",
];

// Every file that declares the MCP server, and where the server map sits in it.
const mcpConfigs = [
  ["agents/claude/.mcp.json", (j) => j.mcpServers],
  ["agents/codex/.mcp.json", (j) => j.mcpServers],
  ["agents/cursor/mcp.json", (j) => j.mcpServers],
  ["agents/grok/mcp.json", (j) => j.mcpServers],
  ["agents/open-plugin/.mcp.json", (j) => j.mcpServers],
  ["copilot/mcp.json", (j) => j.mcpServers],
  ["dist/openai/mcp.json", (j) => j.mcpServers],
  ["mcp_config.json", (j) => j.mcpServers],
  [".kimi-plugin/plugin.json", (j) => j.mcpServers],
  ["gemini-extension.json", (j) => j.mcpServers],
];

const version = readJson(".release-please-manifest.json")?.["."];
if (!version) error(".release-please-manifest.json", 'no version under "."');

// 1. Manifests: same name, same version, paths that exist.
const pathFields = ["mcpServers", "apps", "logo", "icon", "contextFileName"];
for (const file of manifests) {
  const json = readJson(file);
  if (!json) continue;
  if (json.name !== PLUGIN_NAME) error(file, `name is "${json.name}", expected "${PLUGIN_NAME}"`);
  if (json.version !== version) error(file, `version is "${json.version}", expected "${version}"`);
  if (!json.description) error(file, "no description");

  const candidates = { ...json, logo: json.logo ?? json.interface?.logo };
  for (const field of pathFields) {
    for (const value of [candidates[field]].flat()) {
      if (typeof value !== "string" || /^https?:/.test(value)) continue;
      if (!existsSync(join(root, value))) error(file, `${field} points at "${value}", which does not exist`);
    }
  }
}

// 2. MCP configs: one server per file, the same URL everywhere.
for (const [file, pick] of mcpConfigs) {
  const json = readJson(file);
  if (!json) continue;
  const servers = Object.values(pick(json) ?? {});
  if (servers.length !== 1) {
    error(file, `expected exactly one MCP server, found ${servers.length}`);
    continue;
  }
  const server = servers[0];
  const url = server.url ?? server.httpUrl ?? server.serverUrl;
  if (url !== MCP_URL) error(file, `MCP URL is "${url}", expected "${MCP_URL}"`);
}

// 3. Marketplace files list this plugin from the repo root.
const claudeMarket = readJson(".claude-plugin/marketplace.json");
if (claudeMarket && !claudeMarket.plugins?.some((p) => p.name === PLUGIN_NAME && p.source === "./")) {
  error(".claude-plugin/marketplace.json", `no "${PLUGIN_NAME}" entry with source "./"`);
}
const codexMarket = readJson(".agents/plugins/marketplace.json");
if (codexMarket && !codexMarket.plugins?.some((p) => p.name === PLUGIN_NAME && p.source?.path === "./")) {
  error(".agents/plugins/marketplace.json", `no "${PLUGIN_NAME}" entry with source path "./"`);
}

// 4. MCP Registry entry.
const server = readJson("server.json");
if (server) {
  if (server.version !== version) error("server.json", `version is "${server.version}", expected "${version}"`);
  if (!server.remotes?.some((r) => r.type === "streamable-http" && r.url === MCP_URL)) {
    error("server.json", `no streamable-http remote for ${MCP_URL}`);
  }
  if ((server.description ?? "").length > 100) error("server.json", "description is over 100 characters");
}

// 5. The copilot/ folder submitted to awesome-copilot follows Agent Plugins
// 1.0, whose checks reject any top-level field outside the spec.
const AGENT_PLUGINS = "https://agent-plugins.org/schemas/1.0.0";
const agentPluginFields = new Set([
  "$schema", "name", "version", "description", "author", "homepage", "repository", "license", "keywords", "extensions",
]);
const copilotManifest = readJson("copilot/plugin.json");
if (copilotManifest) {
  if (copilotManifest.$schema !== `${AGENT_PLUGINS}/plugin.schema.json`) {
    error("copilot/plugin.json", `$schema must be "${AGENT_PLUGINS}/plugin.schema.json"`);
  }
  for (const field of Object.keys(copilotManifest)) {
    if (!agentPluginFields.has(field)) error("copilot/plugin.json", `"${field}" is not an Agent Plugins 1.0 field`);
  }
}
const copilotMcp = readJson("copilot/mcp.json");
if (copilotMcp) {
  if (copilotMcp.$schema !== `${AGENT_PLUGINS}/mcp.schema.json`) {
    error("copilot/mcp.json", `$schema must be "${AGENT_PLUGINS}/mcp.schema.json"`);
  }
  if (copilotMcp.mcpServers?.[PLUGIN_NAME]?.type !== "streamable-http") {
    error("copilot/mcp.json", `"${PLUGIN_NAME}" must be a streamable-http server`);
  }
}

// 6. Antigravity's marketplace cards recommend 120 to 160 characters.
const antigravityDescription = readJson(".antigravity-plugin/plugin.json")?.description ?? "";
if (antigravityDescription.length > 160) {
  error(".antigravity-plugin/plugin.json", `description is ${antigravityDescription.length} characters; keep it to 160`);
}

// 7. release-please bumps every file that holds a version.
const releaseConfig = readJson("release-please-config.json");
if (releaseConfig) {
  const bumped = new Set((releaseConfig.packages?.["."]?.["extra-files"] ?? []).map((f) => f.path));
  const versioned = [
    ...manifests,
    "server.json",
    // The generated copy carries a version too, and a release must not leave it stale.
    `${OUTPUT_DIRECTORY}/.claude-plugin/plugin.json`,
  ];
  for (const file of new Set(versioned)) {
    if (!bumped.has(file)) error("release-please-config.json", `extra-files does not list ${file}`);
  }
}

// 8. Things a marketplace reviewer would bounce.
// logo-padded.png is the same artwork with the 10% transparent margin
// Antigravity asks for; logo-plate.png puts it on the opaque violet plate
// Cursor's publisher form asks for.
const PNG_SIGNATURE = "89504e470d0a1a0a";
for (const file of ["assets/logo.png", "assets/logo-padded.png", "assets/logo-plate.png"]) {
  const logo = join(root, file);
  if (!existsSync(logo)) {
    error(file, "missing; a manifest's logo field points at it");
    continue;
  }
  const header = readFileSync(logo).subarray(0, 24);
  if (header.subarray(0, 8).toString("hex") !== PNG_SIGNATURE) {
    error(file, "is not a PNG file");
  } else if (header.readUInt32BE(16) !== header.readUInt32BE(20)) {
    error(file, "must be square; marketplaces crop anything else");
  }
}
if (!existsSync(join(root, "LICENSE"))) error("LICENSE", "missing");

// 9. The folder submitted to Anthropic's plugin directory matches its sources.
for (const problem of findStaleFiles()) {
  error(OUTPUT_DIRECTORY, `${problem}; run node scripts/build-claude-directory.mjs`);
}

// 10. The package uploaded to OpenAI's plugin directory matches its sources and its limits.
for (const problem of findStaleOpenAiFiles()) {
  error(OPENAI_OUTPUT_DIRECTORY, `${problem}; run node scripts/build-openai-package.mjs`);
}
for (const problem of findOpenAiListingProblems()) error(OPENAI_OUTPUT_DIRECTORY, problem);

for (const message of errors) console.log(`error    ${message}`);
console.log(`\n${manifests.length} manifests, ${mcpConfigs.length} MCP configs checked: ${errors.length} error(s)`);
process.exit(errors.length > 0 ? 1 : 0);
