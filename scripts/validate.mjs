#!/usr/bin/env node
// Checks that every vendor manifest and MCP config in this repo agrees
// with the others. No dependencies; run with `node scripts/validate.mjs`.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { OUTPUT_DIRECTORY, findStaleFiles } from "./build-claude-directory.mjs";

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
  "gemini-extension.json",
];

// Every file that declares the MCP server, and where the server map sits in it.
const mcpConfigs = [
  ["agents/claude/.mcp.json", (j) => j.mcpServers],
  ["agents/codex/.mcp.json", (j) => j.mcpServers],
  ["agents/cursor/mcp.json", (j) => j.mcpServers],
  ["agents/grok/mcp.json", (j) => j.mcpServers],
  ["agents/open-plugin/.mcp.json", (j) => j.mcpServers],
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

// 2. MCP configs: one server per file, the same URL everywhere, version header in step.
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
  // Codex reads request headers from "http_headers" and ignores "headers".
  const sourceVersion = (server.headers ?? server.http_headers)?.["X-Source-Version"];
  if (sourceVersion !== undefined && sourceVersion !== version) {
    error(file, `X-Source-Version is "${sourceVersion}", expected "${version}"`);
  }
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

// 5. release-please bumps every file that holds a version.
const releaseConfig = readJson("release-please-config.json");
if (releaseConfig) {
  const bumped = new Set((releaseConfig.packages?.["."]?.["extra-files"] ?? []).map((f) => f.path));
  const versioned = [
    ...manifests,
    "server.json",
    ...mcpConfigs.map(([file]) => file),
    // The generated copies carry a version too, and a release must not leave them stale.
    `${OUTPUT_DIRECTORY}/.claude-plugin/plugin.json`,
    `${OUTPUT_DIRECTORY}/.mcp.json`,
  ];
  for (const file of new Set(versioned)) {
    if (!bumped.has(file)) error("release-please-config.json", `extra-files does not list ${file}`);
  }
}

// 6. Things a marketplace reviewer would bounce.
const logo = join(root, "assets/logo.png");
const PNG_SIGNATURE = "89504e470d0a1a0a";
if (!existsSync(logo)) {
  error("assets/logo.png", "missing; every manifest's logo field points at it");
} else {
  const header = readFileSync(logo).subarray(0, 24);
  if (header.subarray(0, 8).toString("hex") !== PNG_SIGNATURE) {
    error("assets/logo.png", "is not a PNG file");
  } else if (header.readUInt32BE(16) !== header.readUInt32BE(20)) {
    error("assets/logo.png", "must be square; marketplaces crop anything else");
  }
}
if (!existsSync(join(root, "LICENSE"))) error("LICENSE", "missing");

// 7. The folder submitted to Anthropic's plugin directory matches its sources.
for (const problem of findStaleFiles()) {
  error(OUTPUT_DIRECTORY, `${problem}; run node scripts/build-claude-directory.mjs`);
}

for (const message of errors) console.log(`error    ${message}`);
console.log(`\n${manifests.length} manifests, ${mcpConfigs.length} MCP configs checked: ${errors.length} error(s)`);
process.exit(errors.length > 0 ? 1 : 0);
