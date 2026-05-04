#!/usr/bin/env node

import { execFileSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const scripts = [
  path.join(__dirname, "scripts", "generate-codex-plugins.mjs"),
  path.join(__dirname, "scripts", "generate-codex-skills.mjs"),
  path.join(__dirname, "scripts", "generate-codex-marketplace.mjs"),
];

for (const scriptPath of scripts) {
  console.log(`\n> node ${path.relative(__dirname, scriptPath).replaceAll("\\", "/")}`);
  execFileSync(process.execPath, [scriptPath], {
    cwd: path.join(__dirname, ".."),
    stdio: "inherit",
  });
}
