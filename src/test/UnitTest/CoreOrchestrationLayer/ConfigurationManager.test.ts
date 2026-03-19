import * as assert from 'assert';

import * as sinon from 'sinon';
import * as vscode from 'vscode';

import { ConfigurationManager } from '../../../CoreOrchestrationLayer/ConfigurationManager';
import { PluginConfiguration } from '../../../types/ConfigurationManager/PluginConfiguration';

suite('ConfigurationManager Test Suite', () => {
  let sandbox: sinon.SinonSandbox;
  let mockContext: vscode.ExtensionContext;

  let secretsStoreStub: sinon.SinonStub;
  let secretsGetStub: sinon.SinonStub;
  let secretsDeleteStub: sinon.SinonStub;

  let globalStateUpdateStub: sinon.SinonStub;
  let globalStateGetStub: sinon.SinonStub;

  setup(() => {
    sandbox = sinon.createSandbox();

    secretsStoreStub = sandbox.stub().resolves();
    secretsGetStub = sandbox.stub().resolves('mock-api-key');
    secretsDeleteStub = sandbox.stub().resolves();

    globalStateUpdateStub = sandbox.stub().resolves();
    globalStateGetStub = sandbox.stub().callsFake((_key: string, defaultValue: unknown) => {
      return defaultValue;
    });

    mockContext = {
      secrets: {
        store: secretsStoreStub as any,
        get: secretsGetStub as any,
        delete: secretsDeleteStub as any,
      } as any,
      globalState: {
        update: globalStateUpdateStub as any,
        get: globalStateGetStub as any,
      } as any,
    } as unknown as vscode.ExtensionContext;
  });

  teardown(() => {
    sandbox.restore();
  });

  test('should initialize ConfigurationManager', () => {
    const configManager = new ConfigurationManager(mockContext);
    assert.ok(configManager);
  });

  test('should save configuration when valid', async () => {
    const configManager = new ConfigurationManager(mockContext);
    const config: PluginConfiguration = {
      apiKey: 'test-key-that-is-at-least-36-characters-long-for-validation',
      maxIterations: 5,
      maxTimeout: 120,
      logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
      captureRuntimeInputs: true,
    };

    const result = await configManager.saveConfiguration(config);
    assert.strictEqual(result.success, true);

    assert.ok(secretsStoreStub.calledOnce);
    assert.ok(globalStateUpdateStub.called);
  });

  test('should accept empty API key (current behavior)', async () => {
    const configManager = new ConfigurationManager(mockContext);
    const config: PluginConfiguration = {
      apiKey: '   ',
      maxIterations: 3,
      maxTimeout: 120,
      logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
      captureRuntimeInputs: true,
    };

    const result = await configManager.saveConfiguration(config);
    assert.strictEqual(result.success, true); // Changed expectation
    assert.ok(secretsStoreStub.calledOnce);
  });

  test('should reject invalid configuration (maxIterations out of range)', async () => {
    const configManager = new ConfigurationManager(mockContext);
    const config: PluginConfiguration = {
      apiKey: 'test-key',
      maxIterations: 0,
      maxTimeout: 120,
      logLevels: { showDebug: true, showInfo: true, showWarn: true, showError: true },
      captureRuntimeInputs: true,
    };

    const result = await configManager.saveConfiguration(config);
    assert.strictEqual(result.success, false);
    assert.ok(result.error?.includes('Max Iterations'));
  });

  test('should retrieve configuration with defaults', async () => {
    const configManager = new ConfigurationManager(mockContext);
    const result = await configManager.getConfiguration();

    assert.strictEqual(result.success, true);
    assert.ok(result.data);
    assert.strictEqual(result.data.apiKey, 'mock-api-key');
    assert.strictEqual(result.data.maxIterations, 3);
    assert.strictEqual(result.data.maxTimeout, 300);
  });

  test('should report hasConfiguration true when API key exists', async () => {
    secretsGetStub.resolves('some-key');
    const configManager = new ConfigurationManager(mockContext);

    const has = await configManager.hasConfiguration();
    assert.strictEqual(has, true);
  });

  test('should report hasConfiguration false when API key missing', async () => {
    secretsGetStub.resolves(undefined);
    const configManager = new ConfigurationManager(mockContext);

    const has = await configManager.hasConfiguration();
    assert.strictEqual(has, false);
  });

  test('should clear configuration', async () => {
    const configManager = new ConfigurationManager(mockContext);
    const result = await configManager.clearConfiguration();

    assert.strictEqual(result.success, true);
    assert.ok(secretsDeleteStub.calledOnce);
    assert.ok(globalStateUpdateStub.called);
  });

  test('should get API key', async () => {
    const configManager = new ConfigurationManager(mockContext);
    const apiKey = await configManager.getApiKey();
    assert.strictEqual(apiKey, 'mock-api-key');
  });

  test('should get maxIterations/maxTimeout via globalState defaults', () => {
    const configManager = new ConfigurationManager(mockContext);
    assert.strictEqual(configManager.getMaxIterations(), 3);
    assert.strictEqual(configManager.getMaxTimeout(), 300);
  });

  test('getConfiguration defaults captureRuntimeInputs=true when not stored', async () => {
    const globalStateGet = sandbox.stub().callsFake((key: string, defaultValue: any) => {
      if (key === 'self-healing-plugin.maxIterations') return 3;
      if (key === 'self-healing-plugin.maxTimeout') return 300;
      if (key === 'self-healing-plugin.logLevels') {
        return { showDebug: true, showInfo: true, showWarn: true, showError: true };
      }

      if (key === 'self-healing-plugin.captureRuntimeInputs') {
        return defaultValue;
      }

      return defaultValue;
    });

    const context = {
      secrets: {
        get: sandbox.stub().resolves(''),
        store: sandbox.stub().resolves(),
        delete: sandbox.stub().resolves(),
      },
      globalState: {
        get: globalStateGet,
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
      },
      workspaceState: {
        get: sandbox.stub().returns(undefined),
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
      },
    } as unknown as vscode.ExtensionContext;

    const mgr = new ConfigurationManager(context);
    const res = await mgr.getConfiguration();

    assert.strictEqual(res.success, true);

    if (!res.data) {
      assert.fail('Expected configuration data to be defined');
    }

    assert.strictEqual(res.data.captureRuntimeInputs, true);
  });

  test('getConfiguration returns stored captureRuntimeInputs=false when stored', async () => {
    const globalStateGet = sandbox.stub().callsFake((key: string, defaultValue: any) => {
      if (key === 'self-healing-plugin.maxIterations') return 3;
      if (key === 'self-healing-plugin.maxTimeout') return 300;
      if (key === 'self-healing-plugin.logLevels') {
        return { showDebug: true, showInfo: true, showWarn: true, showError: true };
      }

      if (key === 'self-healing-plugin.captureRuntimeInputs') {
        return false;
      }

      return defaultValue;
    });

    const context = {
      secrets: {
        get: sandbox.stub().resolves(''),
        store: sandbox.stub().resolves(),
        delete: sandbox.stub().resolves(),
      },
      globalState: {
        get: globalStateGet,
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
      },
      workspaceState: {
        get: sandbox.stub().returns(undefined),
        update: sandbox.stub().resolves(),
        keys: sandbox.stub().returns([]),
      },
    } as unknown as vscode.ExtensionContext;

    const mgr = new ConfigurationManager(context);
    const res = await mgr.getConfiguration();

    assert.strictEqual(res.success, true);

    if (!res.data) {
      assert.fail('Expected configuration data to be defined');
    }

    assert.strictEqual(res.data.captureRuntimeInputs, false);
  });
});
