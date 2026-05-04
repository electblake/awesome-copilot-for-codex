#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

node "$SCRIPT_DIR/scripts/generate-codex-plugins.mjs"
node "$SCRIPT_DIR/scripts/generate-codex-skills.mjs"
node "$SCRIPT_DIR/scripts/generate-codex-marketplace.mjs"
