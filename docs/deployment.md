# Deployment and Distribution

This document describes the production flow to distribute the extension to clients.

## 1. Release Pipeline (GitHub Actions)

Two workflows are now available:

- `.github/workflows/release-vsix.yml`
  - Triggered on tag push (`v*`) or manual dispatch.
  - Builds and packages `self-healing-plugin.vsix`.
  - Uploads the VSIX as a workflow artifact.
  - On tag push, creates a GitHub Release and attaches the VSIX.
- `.github/workflows/publish-marketplaces.yml`
  - Manual workflow to publish on:
    - VS Code Marketplace (`VSCE_PAT` secret required)
    - Open VSX (`OVSX_PAT` secret required)

## 2. One-Time Repository Setup

1. Add secrets in GitHub repository settings:
   - `VSCE_PAT` for VS Code Marketplace publishing
   - `OVSX_PAT` for Open VSX publishing (optional)
2. Ensure `publisher` in `package.json` matches your marketplace publisher.
3. Ensure `version` in `package.json` is incremented before every release.

## 3. Produce a Public Client Build

1. Update version:
   - Edit `package.json` -> `version`
2. Create and push a release tag:
   - `git tag v0.0.2`
   - `git push origin v0.0.2`
3. GitHub Release will include:
   - `self-healing-plugin.vsix`

## 4. Client Installation (Automatic Flow)

Clients can install from your latest GitHub release with one command.

macOS/Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/AlessioBucaioni/saga/main/scripts/install-latest.sh | bash
```

Windows PowerShell:

```powershell
iwr https://raw.githubusercontent.com/AlessioBucaioni/saga/main/scripts/install-latest.ps1 -UseBasicParsing | iex
```

These scripts:

1. Download `self-healing-plugin.vsix` from `releases/latest`.
2. Install it through `code --install-extension`.

## 5. Enterprise/Private Distribution Notes

- For private clients, use private GitHub releases and distribute the VSIX URL through authenticated channels.
- For controlled rollout, keep stable/beta tags (example: `v1.2.0`, `v1.2.0-beta.1`).
- For strict environments, provide an offline package and checksum.
