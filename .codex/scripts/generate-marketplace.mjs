#!/usr/bin/env node

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_FOLDER = path.join(__dirname, "..", "..");

const PLUGINS_DIR = path.join(ROOT_FOLDER, "plugins");
const MARKETPLACE_FILE = path.join(ROOT_FOLDER, ".agents", "plugins", "marketplace.json");

function readPluginMetadata(pluginDir) {
  const pluginJsonPath = path.join(pluginDir, ".github", "plugin", "plugin.json");

  if (!fs.existsSync(pluginJsonPath)) {
    console.warn(`Warning: No plugin.json found for ${path.basename(pluginDir)}`);
    return null;
  }

  try {
    const content = fs.readFileSync(pluginJsonPath, "utf8");
    return JSON.parse(content);
  } catch (error) {
    console.error(`Error reading plugin.json for ${path.basename(pluginDir)}: ${error.message}`);
    return null;
  }
}

function getPluginCategory(metadata) {
  return metadata.interface?.category || "Productivity";
}

function toMarketplaceEntry(dirName, metadata) {
  return {
    name: metadata.name,
    source: {
      source: "local",
      path: `./plugins/${dirName}`,
    },
    policy: {
      installation: "AVAILABLE",
      authentication: "ON_INSTALL",
    },
    category: getPluginCategory(metadata),
  };
}

function generateMarketplace() {
  console.log("Generating Codex marketplace.json...");

  if (!fs.existsSync(PLUGINS_DIR)) {
    console.error(`Error: Plugins directory not found at ${PLUGINS_DIR}`);
    process.exit(1);
  }

  const pluginDirs = fs.readdirSync(PLUGINS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  console.log(`Found ${pluginDirs.length} plugin directories`);

  const plugins = [];
  for (const dirName of pluginDirs) {
    const pluginPath = path.join(PLUGINS_DIR, dirName);
    const metadata = readPluginMetadata(pluginPath);

    if (metadata) {
      plugins.push(toMarketplaceEntry(dirName, metadata));
      console.log(`✓ Added plugin: ${metadata.name}`);
    } else {
      console.log(`✗ Skipped: ${dirName} (no valid plugin.json)`);
    }
  }

  plugins.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  const marketplace = {
    name: "awesome-copilot-for-codex",
    interface: {
      displayName: "Awesome Copilot for Codex",
    },
    plugins,
  };

  const marketplaceDir = path.dirname(MARKETPLACE_FILE);
  if (!fs.existsSync(marketplaceDir)) {
    fs.mkdirSync(marketplaceDir, { recursive: true });
  }

  fs.writeFileSync(MARKETPLACE_FILE, JSON.stringify(marketplace, null, 2) + "\n");

  console.log(`\n✓ Successfully generated Codex marketplace.json with ${plugins.length} local plugins`);
  console.log(`  Location: ${MARKETPLACE_FILE}`);
  console.log("  Note: This baseline marketplace only lists repo-local plugins and does not yet materialize .codex-plugin manifests.");
}

generateMarketplace();
