#!/usr/bin/env bash
set -euo pipefail

REPO="${SELF_HEALING_REPO:-AlessioBucaioni/saga}"
ASSET_NAME="${SELF_HEALING_ASSET_NAME:-self-healing-plugin.vsix}"
DOWNLOAD_URL="https://github.com/${REPO}/releases/latest/download/${ASSET_NAME}"
TEMP_VSIX="${TMPDIR:-/tmp}/${ASSET_NAME}"

if ! command -v code >/dev/null 2>&1; then
  echo "VS Code CLI command 'code' was not found in PATH."
  echo "Open VS Code and run: 'Shell Command: Install code command in PATH'."
  exit 1
fi

echo "Downloading latest release from ${DOWNLOAD_URL}"
curl -fsSL "${DOWNLOAD_URL}" -o "${TEMP_VSIX}"

echo "Installing ${ASSET_NAME}"
code --install-extension "${TEMP_VSIX}" --force

echo "Self-Healing plugin installed successfully."
