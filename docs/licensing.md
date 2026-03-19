# Licensing Integration

This plugin now includes an optional license gate that runs before `Run Self Healing`.

## 1. Extension-Side Behavior

When licensing is enabled:

1. The extension reads a secure license key from VS Code SecretStorage.
2. It calls your licensing API before each run.
3. It allows or blocks execution based on subscription status.

Supported statuses from the licensing backend:

- `active` -> allow execution
- `paused`, `expired`, `suspended`, `revoked`, `invalid` -> block execution

If API is temporarily unavailable:

- It can use a cached active result (if enabled and still valid).
- Or block execution (default secure behavior).

## 2. Configuration Keys

Set these in VS Code settings (`settings.json`):

- `self-healing-plugin.licensing.enabled` (boolean)
- `self-healing-plugin.licensing.validationUrl` (string, HTTPS endpoint)
- `self-healing-plugin.licensing.timeoutSeconds` (integer)
- `self-healing-plugin.licensing.cacheTtlSeconds` (integer fallback TTL)
- `self-healing-plugin.licensing.allowCachedLicenseWhenOffline` (boolean)
- `self-healing-plugin.licensing.failOpen` (boolean, default false)

## 3. Configuration Panel Flow

All licensing controls are managed inside the Self-Healing configuration webview:

- Enable/disable licensing
- Set/update license key
- Configure licensing endpoint and timeout
- Configure cache/fallback behavior
- Run immediate `Verify License` from the same panel

## 4. Expected Licensing API Contract

Request (`POST` JSON):

```json
{
  "licenseKey": "shc_xxx",
  "extensionVersion": "0.0.1",
  "extensionId": "efpiem.self-healing-plugin",
  "machineId": "vscode-machine-id",
  "vscodeVersion": "1.105.0",
  "platform": "darwin"
}
```

Response (`200` JSON):

```json
{
  "status": "active",
  "reason": "Subscription active",
  "cacheTtlSeconds": 3600
}
```

Paused example:

```json
{
  "status": "paused",
  "reason": "Subscription paused by billing system"
}
```

## 5. Security Notes

- License keys are stored in VS Code SecretStorage, not plain `settings.json`.
- Keep `failOpen` disabled in production.
- Enforce HTTPS on the validation endpoint.
