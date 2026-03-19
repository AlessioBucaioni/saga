$ErrorActionPreference = "Stop"

$repo = if ($env:SELF_HEALING_REPO) { $env:SELF_HEALING_REPO } else { "AlessioBucaioni/saga" }
$assetName = if ($env:SELF_HEALING_ASSET_NAME) { $env:SELF_HEALING_ASSET_NAME } else { "self-healing-plugin.vsix" }
$downloadUrl = "https://github.com/$repo/releases/latest/download/$assetName"
$tempFile = Join-Path $env:TEMP $assetName

if (-not (Get-Command code -ErrorAction SilentlyContinue)) {
  Write-Error "VS Code CLI command 'code' was not found in PATH."
}

Write-Host "Downloading latest release from $downloadUrl"
Invoke-WebRequest -Uri $downloadUrl -OutFile $tempFile

Write-Host "Installing $assetName"
code --install-extension $tempFile --force

Write-Host "Self-Healing plugin installed successfully."
