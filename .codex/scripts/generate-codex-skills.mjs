#!/usr/bin/env node

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import yaml from "js-yaml";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_FOLDER = path.join(__dirname, "..", "..");
const GENERATED_STATE_DIR = path.join(ROOT_FOLDER, ".codex", ".generated");
const GENERATED_STATE_FILE = path.join(GENERATED_STATE_DIR, "codex-skills.json");

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) {
    return fallback;
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function removePreviousOutputs() {
  const previous = readJson(GENERATED_STATE_FILE, { outputs: [] });
  for (const relativePath of previous.outputs || []) {
    const absolutePath = path.join(ROOT_FOLDER, relativePath);
    if (fs.existsSync(absolutePath)) {
      fs.rmSync(absolutePath, { force: true });
      console.log(`- Removed generated file: ${relativePath}`);
      const parentDir = path.dirname(absolutePath);
      if (fs.existsSync(parentDir) && fs.readdirSync(parentDir).length === 0) {
        fs.rmdirSync(parentDir);
      }
    }
  }
}

function writeGeneratedOutputs(outputs) {
  ensureDir(GENERATED_STATE_DIR);
  fs.writeFileSync(GENERATED_STATE_FILE, JSON.stringify({ outputs }, null, 2) + "\n");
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

function findSkillDirs(rootDir) {
  const results = [];

  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(entryPath);
      } else if (entry.isFile() && entry.name === "SKILL.md") {
        results.push(path.dirname(entryPath));
      }
    }
  }

  if (fs.existsSync(rootDir)) {
    walk(rootDir);
  }

  return results.sort();
}

function readSkillFrontmatter(skillFilePath) {
  const content = fs.readFileSync(skillFilePath, "utf8");
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    throw new Error(`Missing frontmatter in ${skillFilePath}`);
  }

  return yaml.load(match[1]);
}

function findContainingPlugin(skillDir) {
  const relative = path.relative(ROOT_FOLDER, skillDir);
  const parts = relative.split(path.sep);
  if (parts.length >= 3 && parts[0] === "plugins") {
    return path.join(ROOT_FOLDER, parts[0], parts[1]);
  }

  return null;
}

function readPluginMcpDependencies(pluginDir) {
  if (!pluginDir) {
    return [];
  }

  const mcpPath = path.join(pluginDir, ".mcp.json");
  if (!fs.existsSync(mcpPath)) {
    return [];
  }

  const parsed = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
  const servers = parsed.mcpServers || {};

  return Object.entries(servers).map(([name, config]) => {
    const dependency = {
      type: "mcp",
      value: name,
      description: `${name} MCP server`,
    };

    if (config.type === "http") {
      dependency.transport = "streamable_http";
    } else if (config.type === "stdio") {
      dependency.transport = "stdio";
    }

    if (typeof config.url === "string") {
      dependency.url = config.url;
    }

    return dependency;
  });
}

function buildSkillMetadata(skillDir) {
  const skillFilePath = path.join(skillDir, "SKILL.md");
  const frontmatter = readSkillFrontmatter(skillFilePath);
  const data = {
    interface: {
      display_name: toTitleCase(frontmatter.name),
      short_description: truncate(frontmatter.description, 140),
    },
  };

  const dependencies = readPluginMcpDependencies(findContainingPlugin(skillDir));
  if (dependencies.length > 0) {
    data.dependencies = {
      tools: dependencies,
    };
  }

  return data;
}

function generateCodexSkills() {
  console.log("Generating skill agents/openai.yaml files...");
  removePreviousOutputs();

  const skillDirs = [
    ...findSkillDirs(path.join(ROOT_FOLDER, "skills")),
    ...findSkillDirs(path.join(ROOT_FOLDER, "plugins")),
  ];

  const outputs = [];

  for (const skillDir of skillDirs) {
    const targetDir = path.join(skillDir, "agents");
    const targetFile = path.join(targetDir, "openai.yaml");
    const relativeTargetFile = path.relative(ROOT_FOLDER, targetFile);

    ensureDir(targetDir);
    const metadata = buildSkillMetadata(skillDir);
    const yamlText = yaml.dump(metadata, {
      lineWidth: 100,
      noRefs: true,
    });

    fs.writeFileSync(targetFile, yamlText);
    outputs.push(relativeTargetFile);
    console.log(`✓ Generated ${relativeTargetFile}`);
  }

  writeGeneratedOutputs(outputs);
  console.log(`\n✓ Generated ${outputs.length} skill metadata files`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  generateCodexSkills();
}

export {
  generateCodexSkills,
};
