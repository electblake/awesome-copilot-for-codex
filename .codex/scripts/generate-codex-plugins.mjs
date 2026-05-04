#!/usr/bin/env node

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_FOLDER = path.join(__dirname, "..", "..");
const PLUGINS_DIR = path.join(ROOT_FOLDER, "plugins");
const GENERATED_STATE_DIR = path.join(ROOT_FOLDER, ".codex", ".generated");
const GENERATED_STATE_FILE = path.join(GENERATED_STATE_DIR, "codex-plugins.json");

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) {
    return fallback;
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function exists(pathLike) {
  return fs.existsSync(pathLike);
}

function isDirectory(pathLike) {
  return exists(pathLike) && fs.statSync(pathLike).isDirectory();
}

function isFile(pathLike) {
  return exists(pathLike) && fs.statSync(pathLike).isFile();
}

function getPluginDirectories() {
  return fs.readdirSync(PLUGINS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function toTitleCase(value) {
  return value
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function truncate(value, maxLength) {
  if (!value || value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 3).trimEnd()}...`;
}

function removePreviousGeneratedMcpFiles() {
  const previous = readJson(GENERATED_STATE_FILE, { managedMcpOutputs: [] });
  for (const relativePath of previous.managedMcpOutputs || []) {
    const absolutePath = path.join(ROOT_FOLDER, relativePath);
    if (fs.existsSync(absolutePath)) {
      fs.rmSync(absolutePath, { force: true });
      console.log(`- Removed generated file: ${relativePath}`);
    }
  }
}

function extractFlowStudioMcpConfig() {
  const readmePath = path.join(ROOT_FOLDER, "plugins", "flowstudio-power-automate", "README.md");
  const readme = fs.readFileSync(readmePath, "utf8");
  const match = readme.match(/```json\r?\n([\s\S]*?)```/);

  if (!match) {
    throw new Error("Could not find JSON MCP example in plugins/flowstudio-power-automate/README.md");
  }

  const parsed = JSON.parse(match[1]);
  if (!parsed.servers || !parsed.servers.flowstudio) {
    throw new Error("FlowStudio README MCP example does not define servers.flowstudio");
  }

  return {
    mcpServers: {
      flowstudio: parsed.servers.flowstudio,
    },
  };
}

function generateManagedMcpFiles() {
  console.log("Generating managed plugin MCP files...");
  removePreviousGeneratedMcpFiles();

  const outputs = [];
  const flowStudioOutput = path.join("plugins", "flowstudio-power-automate", ".mcp.json");
  const flowStudioManifest = extractFlowStudioMcpConfig();

  fs.writeFileSync(
    path.join(ROOT_FOLDER, flowStudioOutput),
    JSON.stringify(flowStudioManifest, null, 2) + "\n",
  );
  outputs.push(flowStudioOutput);
  console.log(`✓ Generated ${flowStudioOutput}`);

  ensureDir(GENERATED_STATE_DIR);
  fs.writeFileSync(GENERATED_STATE_FILE, JSON.stringify({ managedMcpOutputs: outputs }, null, 2) + "\n");
  console.log(`✓ Generated ${outputs.length} managed plugin MCP file`);
}

function removeGeneratedPluginDirs(pluginDirs) {
  for (const dirName of pluginDirs) {
    const codexPluginDir = path.join(PLUGINS_DIR, dirName, ".codex-plugin");
    if (exists(codexPluginDir)) {
      fs.rmSync(codexPluginDir, { recursive: true, force: true });
      console.log(`- Removed generated directory: plugins/${dirName}/.codex-plugin`);
    }
  }
}

function buildCapabilities(pluginRoot) {
  const capabilities = new Set();

  if (isDirectory(path.join(pluginRoot, "skills")) || isDirectory(path.join(pluginRoot, "agents"))) {
    capabilities.add("Write");
  }

  if (isFile(path.join(pluginRoot, ".mcp.json"))) {
    capabilities.add("Interactive");
  }

  if (capabilities.size === 0) {
    capabilities.add("Write");
  }

  return [...capabilities];
}

function buildCodexPluginManifest(pluginRoot, upstreamManifest) {
  const manifest = {
    name: upstreamManifest.name,
    version: upstreamManifest.version || "1.0.0",
    description: upstreamManifest.description || `${upstreamManifest.name} plugin`,
  };

  if (upstreamManifest.author) {
    manifest.author = upstreamManifest.author;
  }
  if (upstreamManifest.homepage) {
    manifest.homepage = upstreamManifest.homepage;
  }
  if (upstreamManifest.repository) {
    manifest.repository = upstreamManifest.repository;
  }
  if (upstreamManifest.license) {
    manifest.license = upstreamManifest.license;
  }
  if (Array.isArray(upstreamManifest.keywords) && upstreamManifest.keywords.length > 0) {
    manifest.keywords = upstreamManifest.keywords;
  }

  if (isDirectory(path.join(pluginRoot, "skills"))) {
    manifest.skills = "./skills";
  }
  if (isFile(path.join(pluginRoot, "hooks.json"))) {
    manifest.hooks = "./hooks.json";
  }
  if (isFile(path.join(pluginRoot, ".mcp.json"))) {
    manifest.mcpServers = "./.mcp.json";
  }

  const displayName = upstreamManifest.interface?.displayName || toTitleCase(upstreamManifest.name);
  const developerName = upstreamManifest.interface?.developerName || upstreamManifest.author?.name || "Awesome Copilot Community";
  const shortDescription = upstreamManifest.interface?.shortDescription || truncate(manifest.description, 120);
  const longDescription = upstreamManifest.interface?.longDescription || manifest.description;
  const category = upstreamManifest.interface?.category || "Productivity";
  const websiteURL = upstreamManifest.interface?.websiteURL || upstreamManifest.homepage || upstreamManifest.repository;

  manifest.interface = {
    displayName,
    shortDescription,
    longDescription,
    developerName,
    category,
    capabilities: upstreamManifest.interface?.capabilities || buildCapabilities(pluginRoot),
  };

  if (websiteURL) {
    manifest.interface.websiteURL = websiteURL;
  }

  return manifest;
}

function generateCodexPlugins() {
  if (!exists(PLUGINS_DIR)) {
    throw new Error(`Plugins directory not found at ${PLUGINS_DIR}`);
  }

  console.log("Generating Codex plugin artifacts...");
  generateManagedMcpFiles();

  const pluginDirs = getPluginDirectories();
  console.log(`Generating Codex plugin manifests for ${pluginDirs.length} plugins...`);
  removeGeneratedPluginDirs(pluginDirs);

  let generatedCount = 0;

  for (const dirName of pluginDirs) {
    const pluginRoot = path.join(PLUGINS_DIR, dirName);
    const upstreamManifestPath = path.join(pluginRoot, ".github", "plugin", "plugin.json");

    if (!isFile(upstreamManifestPath)) {
      console.log(`✗ Skipped plugins/${dirName} (missing .github/plugin/plugin.json)`);
      continue;
    }

    const upstreamManifest = readJson(upstreamManifestPath);
    const codexManifest = buildCodexPluginManifest(pluginRoot, upstreamManifest);
    const codexPluginDir = path.join(pluginRoot, ".codex-plugin");
    const codexManifestPath = path.join(codexPluginDir, "plugin.json");

    fs.mkdirSync(codexPluginDir, { recursive: true });
    fs.writeFileSync(codexManifestPath, JSON.stringify(codexManifest, null, 2) + "\n");

    generatedCount += 1;
    console.log(`✓ Generated plugins/${dirName}/.codex-plugin/plugin.json`);
  }

  console.log(`\n✓ Generated ${generatedCount} Codex plugin manifests`);
  return generatedCount;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  generateCodexPlugins();
}

export {
  generateCodexPlugins,
};
