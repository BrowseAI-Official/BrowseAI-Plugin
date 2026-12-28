#!/usr/bin/env node
// Builds dist/openai, the package uploaded to OpenAI's plugin directory, which
// lists plugins in both ChatGPT and Codex.
//
// The directory takes a ZIP holding one plugin root, finds the MCP server in a
// root mcp.json, and reads its listing, review cases and OAuth settings from
// extensions["com.openai"]. Our Codex manifest points at agents/codex/, which a
// ZIP cannot reach, so the package gets its own folder.
//
//   node scripts/build-openai-package.mjs           write the folder
//   node scripts/build-openai-package.mjs --check   exit 1 when it is stale
//
// To upload: cd dist/openai && zip -r ../../browse-ai-openai.zip .
//
// No dependencies. Everything in dist/openai is generated: edit the Codex
// manifest, the Codex MCP config or scripts/openai-directory/openai.json.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const OUTPUT_DIRECTORY = "dist/openai";

const SOURCE = "scripts/openai-directory/openai.json";
const PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

// Root fields of the Codex manifest that an Agent Plugins manifest also takes.
const IDENTITY_FIELDS = ["name", "version", "description", "author", "homepage", "repository", "license", "keywords"];

const isRunDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isRunDirectly) main();

function main() {
  if (process.argv.includes("--check")) {
    const problems = [...findStaleFiles(), ...findListingProblems()];
    for (const problem of problems) console.error(`✗ ${problem}`);
    if (problems.length > 0) {
      console.error(`\n${OUTPUT_DIRECTORY} is stale or invalid. Run: node scripts/build-openai-package.mjs`);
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
  for (const problem of findListingProblems()) console.error(`✗ ${problem}`);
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
  const manifest = packageManifest();

  files.set("plugin.json", toJson(manifest));
  files.set("mcp.json", toJson(packageMcpConfig()));
  const { logo, composerIcon } = manifest.extensions["com.openai"].interface;
  for (const icon of new Set([logo, composerIcon])) {
    files.set(icon.replace(/^\.\//, ""), readFileSync(join(ROOT, icon)));
  }
  files.set("LICENSE", readFileSync(join(ROOT, "LICENSE")));
  return files;
}

// The submission limits from https://developers.openai.com/plugins/deploy/submission.
// An upload accepts more than this, but the review form does not.
export function findListingProblems() {
  const { interface: listing, review, publication } = source().plugin;
  const problems = [];
  const problem = (message) => problems.push(`${SOURCE}: ${message}`);

  for (const [field, max] of [["displayName", 30], ["shortDescription", 30], ["longDescription", 4000], ["developerName", 80]]) {
    const value = listing[field];
    if (typeof value !== "string" || value.trim() === "") problem(`interface.${field} is required`);
    else if (value.length > max) problem(`interface.${field} is ${value.length} characters; the limit is ${max}`);
  }
  for (const field of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
    if (!/^https:\/\//.test(listing[field] ?? "")) problem(`interface.${field} must be an HTTPS URL`);
  }
  const prompts = [listing.defaultPrompt ?? []].flat();
  if (prompts.length > 3) problem("interface.defaultPrompt takes at most 3 prompts");
  for (const prompt of prompts) {
    if (prompt.length > 128) problem(`interface.defaultPrompt "${prompt.slice(0, 40)}…" is over 128 characters`);
  }
  if ((listing.capabilities ?? []).length > 20) problem("interface.capabilities takes at most 20 entries");
  for (const capability of listing.capabilities ?? []) {
    if (capability.length > 120) problem(`interface.capabilities "${capability.slice(0, 40)}…" is over 120 characters`);
  }

  const { positive = [], negative = [] } = review?.test_cases ?? {};
  if (positive.length !== 5) problem(`review needs exactly 5 positive test cases, not ${positive.length}`);
  if (negative.length !== 3) problem(`review needs exactly 3 negative test cases, not ${negative.length}`);
  positive.forEach((testCase, index) => {
    for (const field of ["description", "prompt", "tools_triggered", "expected_behavior"]) {
      if (!testCase[field]) problem(`positive test case ${index + 1} has no ${field}`);
    }
  });
  negative.forEach((testCase, index) => {
    for (const field of ["description", "prompt"]) {
      if (!testCase[field]) problem(`negative test case ${index + 1} has no ${field}`);
    }
  });
  // OpenAI reapplies a value in the package over the one in the dashboard, and
  // the notes have to describe each submission.
  if (publication?.release_notes !== undefined) problem("enter the release notes in OpenAI's dashboard, not in the package");
  return problems;
}

// Identity from the Codex manifest, listing and review from the OpenAI source.
function packageManifest() {
  const codex = readJson(".codex-plugin/plugin.json");
  const identity = Object.fromEntries(IDENTITY_FIELDS.filter((field) => field in codex).map((field) => [field, codex[field]]));
  return { $schema: PLUGIN_SCHEMA, ...identity, extensions: { "com.openai": source().plugin } };
}

// The Codex MCP server, as the one streamable HTTP server OpenAI connects to.
function packageMcpConfig() {
  const servers = readJson(readJson(".codex-plugin/plugin.json").mcpServers).mcpServers;
  const entries = Object.entries(servers);
  if (entries.length !== 1) throw new Error(`OpenAI connects exactly one MCP server; the Codex config has ${entries.length}`);
  const [[key, { url }]] = entries;
  return {
    $schema: MCP_SCHEMA,
    mcpServers: {
      [key]: { type: "streamable-http", url, extensions: { "com.openai": { auth: source().mcpAuth } } }
    }
  };
}

function source() {
  return readJson(SOURCE);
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
