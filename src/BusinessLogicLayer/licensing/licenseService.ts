import * as vscode from 'vscode';

import { Logger, ModuleLogger } from '../../utils/Logger';

type LicenseStatus =
  | 'active'
  | 'paused'
  | 'expired'
  | 'suspended'
  | 'revoked'
  | 'invalid'
  | 'unknown';

interface LicensingSettings {
  enabled: boolean;
  validationUrl: string;
  timeoutSeconds: number;
  cacheTtlSeconds: number;
  allowCachedLicenseWhenOffline: boolean;
  failOpen: boolean;
}

interface LicenseCacheEntry {
  status: LicenseStatus;
  reason?: string;
  checkedAt: number;
  expiresAt: number;
}

interface RemoteValidationResponse {
  status: string;
  reason?: string;
  cacheTtlSeconds?: number;
}

export interface LicenseValidationResult {
  allowed: boolean;
  reason?: string;
  warning?: string;
}

export class LicenseService {
  private static readonly LICENSE_KEY_SECRET = 'self-healing-plugin.licenseKey';
  private static readonly LICENSE_CACHE_STATE_KEY = 'self-healing-plugin.licenseCache';
  private static readonly DEFAULT_TIMEOUT_SECONDS = 8;
  private static readonly DEFAULT_CACHE_TTL_SECONDS = 3600;

  constructor(private readonly context: vscode.ExtensionContext) {}

  private get logger(): ModuleLogger {
    return Logger.getInstance('License');
  }

  public async validateForExecution(): Promise<LicenseValidationResult> {
    const settings = this.getLicensingSettings();
    if (!settings.enabled) {
      return { allowed: true };
    }

    const licenseKey = await this.getLicenseKey();
    if (!licenseKey) {
      return {
        allowed: false,
        reason:
          'No license key configured. Run "Self-Healing: Configure License Key" from the Command Palette.',
      };
    }

    if (!settings.validationUrl) {
      return {
        allowed: false,
        reason:
          'Licensing is enabled but no validation URL is configured. Set `self-healing-plugin.licensing.validationUrl`.',
      };
    }

    try {
      const response = await this.callValidationEndpoint(settings, licenseKey);
      const status = this.normalizeStatus(response.status);
      const reason = response.reason?.trim();
      const cacheTtlSeconds = this.normalizePositiveInt(
        response.cacheTtlSeconds,
        settings.cacheTtlSeconds,
      );

      await this.writeCache({
        status,
        reason,
        checkedAt: Date.now(),
        expiresAt: Date.now() + cacheTtlSeconds * 1000,
      });

      if (status === 'active') {
        return { allowed: true };
      }

      return {
        allowed: false,
        reason: reason || this.defaultReasonForStatus(status),
      };
    } catch (error) {
      return this.resolveFallback(settings, error);
    }
  }

  public async getLicenseKey(): Promise<string> {
    const key = await this.context.secrets.get(LicenseService.LICENSE_KEY_SECRET);
    return key?.trim() ?? '';
  }

  public async setLicenseKey(licenseKey: string): Promise<void> {
    await this.context.secrets.store(LicenseService.LICENSE_KEY_SECRET, licenseKey.trim());
  }

  public async clearLicenseKey(): Promise<void> {
    await this.context.secrets.delete(LicenseService.LICENSE_KEY_SECRET);
  }

  private getLicensingSettings(): LicensingSettings {
    const config = vscode.workspace.getConfiguration('self-healing-plugin');
    const validationUrl = config.get<string>('licensing.validationUrl', '').trim();

    return {
      enabled: config.get<boolean>('licensing.enabled', false),
      validationUrl,
      timeoutSeconds: this.normalizePositiveInt(
        config.get<number>('licensing.timeoutSeconds'),
        LicenseService.DEFAULT_TIMEOUT_SECONDS,
      ),
      cacheTtlSeconds: this.normalizePositiveInt(
        config.get<number>('licensing.cacheTtlSeconds'),
        LicenseService.DEFAULT_CACHE_TTL_SECONDS,
      ),
      allowCachedLicenseWhenOffline: config.get<boolean>(
        'licensing.allowCachedLicenseWhenOffline',
        true,
      ),
      failOpen: config.get<boolean>('licensing.failOpen', false),
    };
  }

  private async callValidationEndpoint(
    settings: LicensingSettings,
    licenseKey: string,
  ): Promise<RemoteValidationResponse> {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), settings.timeoutSeconds * 1000);

    try {
      const response = await fetch(settings.validationUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          licenseKey,
          extensionVersion: this.context.extension.packageJSON.version,
          extensionId: this.context.extension.id,
          machineId: vscode.env.machineId,
          vscodeVersion: vscode.version,
          platform: process.platform,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`License API returned HTTP ${response.status}`);
      }

      const parsed = (await response.json()) as Partial<RemoteValidationResponse>;
      if (!parsed || typeof parsed.status !== 'string' || parsed.status.trim().length === 0) {
        throw new Error('License API response is missing a valid "status" field.');
      }

      return {
        status: parsed.status,
        reason: typeof parsed.reason === 'string' ? parsed.reason : undefined,
        cacheTtlSeconds:
          typeof parsed.cacheTtlSeconds === 'number' ? parsed.cacheTtlSeconds : undefined,
      };
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  private async resolveFallback(
    settings: LicensingSettings,
    error: unknown,
  ): Promise<LicenseValidationResult> {
    const errorMessage = this.getErrorMessage(error);
    const cached = this.readCache();
    if (settings.allowCachedLicenseWhenOffline && cached && this.isCachedActive(cached)) {
      const validUntil = new Date(cached.expiresAt).toLocaleString();
      const warning = `Licensing endpoint unreachable (${errorMessage}). Using cached active license until ${validUntil}.`;
      this.logger.warn(warning);
      return { allowed: true, warning };
    }

    if (settings.failOpen) {
      const warning = `Licensing endpoint unreachable (${errorMessage}). Proceeding because fail-open is enabled.`;
      this.logger.warn(warning);
      return { allowed: true, warning };
    }

    return {
      allowed: false,
      reason: `Could not validate license: ${errorMessage}`,
    };
  }

  private defaultReasonForStatus(status: LicenseStatus): string {
    switch (status) {
      case 'paused':
        return 'Subscription is currently paused.';
      case 'expired':
        return 'Subscription is expired.';
      case 'suspended':
        return 'Subscription is suspended.';
      case 'revoked':
        return 'License was revoked.';
      case 'invalid':
        return 'License key is invalid.';
      case 'unknown':
        return 'Licensing service returned an unsupported status.';
      case 'active':
        return 'License is active.';
    }
  }

  private readCache(): LicenseCacheEntry | undefined {
    const cached = this.context.globalState.get<LicenseCacheEntry>(
      LicenseService.LICENSE_CACHE_STATE_KEY,
    );
    if (!cached) {
      return undefined;
    }

    if (
      typeof cached.expiresAt !== 'number' ||
      typeof cached.checkedAt !== 'number' ||
      typeof cached.status !== 'string'
    ) {
      return undefined;
    }

    return cached;
  }

  private async writeCache(entry: LicenseCacheEntry): Promise<void> {
    await this.context.globalState.update(LicenseService.LICENSE_CACHE_STATE_KEY, entry);
  }

  private isCachedActive(cache: LicenseCacheEntry): boolean {
    return cache.status === 'active' && cache.expiresAt > Date.now();
  }

  private normalizePositiveInt(value: number | undefined, fallback: number): number {
    if (typeof value !== 'number' || Number.isNaN(value) || value <= 0) {
      return fallback;
    }
    return Math.floor(value);
  }

  private normalizeStatus(status: string): LicenseStatus {
    const normalized = status.trim().toLowerCase();
    if (
      normalized === 'active' ||
      normalized === 'paused' ||
      normalized === 'expired' ||
      normalized === 'suspended' ||
      normalized === 'revoked' ||
      normalized === 'invalid'
    ) {
      return normalized;
    }
    return 'unknown';
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }
}
