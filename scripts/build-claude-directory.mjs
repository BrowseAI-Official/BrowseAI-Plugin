#!/usr/bin/env node
// Builds dist/claude, the folder submitted to Anthropic's plugin directory.
//
// The directory scans every file in the folder it is given and installs only
// that folder, so it gets a copy that holds the Claude plugin and nothing else:
// no other vendor's manifest, no repository tooling, no tests.
//
//   node scripts/build-claude-directory.mjs           write the folder
//   node scripts/build-claude-directory.mjs --check   exit 1 when it is stale
//
// No dependencies. Everything in dist/claude is generated: edit the sources.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const OUTPUT_DIRECTORY = "dist/claude";
export const SOURCE_NAME = "claude-directory-plugin";

const ICON_PATH = ".claude-plugin/icon.png";
const MCP_CONFIG_PATH = ".mcp.json";
const MCP_SERVER_KEY = "browse-ai";
const TEST_FILE = /\.test\.(ts|mjs)$/;

const isRunDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isRunDirectly) main();

function main() {
  if (process.argv.includes("--check")) {
    const problems = findStaleFiles();
    for (const problem of problems) console.error(`✗ ${problem}`);
    if (problems.length > 0) {
      console.error(`\n${OUTPUT_DIRECTORY} is stale. Run: node scripts/build-claude-directory.mjs`);
      process.exit(1);
    }
    console.log(`${OUTPUT_DIRECTORY} is up to date.`);
    return;
  }

  const files = expectedFiles();
  rmSync(join(ROOT, OUTPUT_DIRECTORY), { recursive: true, force: true });
  for (const [path, content] of files) {
    const target = join(ROOT, OUTPUT_DIRECTORY, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  console.log(`Wrote ${files.size} files to ${OUTPUT_DIRECTORY}.`);
}

// Every way the folder on disk differs from what the sources produce.
export function findStaleFiles() {
  const expected = expectedFiles();
  const outputRoot = join(ROOT, OUTPUT_DIRECTORY);
  const actualPaths = existsSync(outputRoot) ? listFiles(outputRoot).map((file) => relative(outputRoot, file)) : [];
  const problems = [];

  for (const [path, content] of expected) {
    const target = join(outputRoot, path);
    if (!existsSync(target)) problems.push(`${OUTPUT_DIRECTORY}/${path} is missing`);
    else if (!readFileSync(target).equals(content)) problems.push(`${OUTPUT_DIRECTORY}/${path} differs from its source`);
  }
  for (const path of actualPaths) {
    if (!expected.has(path)) problems.push(`${OUTPUT_DIRECTORY}/${path} has no source`);
  }
  return problems;
}

// Path inside the folder, mapped to the bytes it should hold.
export function expectedFiles() {
  const files = new Map();

  files.set(".claude-plugin/plugin.json", toJson(directoryManifest()));
  files.set(ICON_PATH, readFileSync(join(ROOT, rootManifest().icon)));
  files.set(MCP_CONFIG_PATH, toJson(directoryMcpConfig()));
  files.set("README.md", readFileSync(join(ROOT, "scripts/claude-directory/README.md")));
  files.set("LICENSE", readFileSync(join(ROOT, "LICENSE")));

  const skillsRoot = join(ROOT, "skills");
  for (const file of listFiles(skillsRoot)) {
    if (TEST_FILE.test(file)) continue;
    files.set(join("skills", relative(skillsRoot, file)), readFileSync(file));
  }
  return files;
}

// The root manifest, with the icon and the MCP config where the directory reads them.
function directoryManifest() {
  return { ...rootManifest(), icon: `./${ICON_PATH}`, mcpServers: `./${MCP_CONFIG_PATH}` };
}

// The Claude MCP config under its own source name, so installs from the
// directory can be told apart from installs of this repository.
function directoryMcpConfig() {
  const config = readJson(rootManifest().mcpServers);
  config.mcpServers[MCP_SERVER_KEY].headers["X-Source-Name"] = SOURCE_NAME;
  return config;
}

function rootManifest() {
  return readJson(".claude-plugin/plugin.json");
}

function readJson(path) {
  return JSON.parse(readFileSync(join(ROOT, path), "utf8"));
}

function toJson(value) {
  return Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
}

function listFiles(directory) {
  return readdirSync(directory)
    .sort()
    .flatMap((entry) => {
      const full = join(directory, entry);
      return statSync(full).isDirectory() ? listFiles(full) : [full];
    });
}
