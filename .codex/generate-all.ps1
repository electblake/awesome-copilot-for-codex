$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

node (Join-Path $ScriptDir "scripts/generate-codex-plugins.mjs")
node (Join-Path $ScriptDir "scripts/generate-codex-skills.mjs")
node (Join-Path $ScriptDir "scripts/generate-codex-marketplace.mjs")
