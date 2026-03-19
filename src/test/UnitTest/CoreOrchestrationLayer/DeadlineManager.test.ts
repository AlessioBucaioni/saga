import * as assert from 'assert';

import * as sinon from 'sinon';

import { DeadlineManager } from '../../../CoreOrchestrationLayer/DeadlineManager';

suite('DeadlineManager Test Suite', () => {
  let clock: sinon.SinonFakeTimers;

  setup(() => {
    // Reset singleton between tests
    (DeadlineManager as any).instance = undefined;
    clock = sinon.useFakeTimers({ now: 1_000_000 });
  });

  teardown(() => {
    clock.restore();
    (DeadlineManager as any).instance = undefined;
  });

  test('should return same instance (singleton)', () => {
    const a = DeadlineManager.getInstance();
    const b = DeadlineManager.getInstance();
    assert.strictEqual(a, b);
  });

  test('should not exceed deadline before start', () => {
    const manager = DeadlineManager.getInstance();
    assert.strictEqual(manager.isDeadlineExceeded(), false);
    assert.strictEqual(manager.getRemainingTime(), 0);
  });

  test('should track remaining time and exceed after timeout', () => {
    const manager = DeadlineManager.getInstance();
    manager.start(1000);

    const remainingStart = manager.getRemainingTime();
    assert.ok(remainingStart <= 1000);
    assert.ok(remainingStart > 0);
    assert.strictEqual(manager.isDeadlineExceeded(), false);

    clock.tick(1001);
    assert.strictEqual(manager.isDeadlineExceeded(), true);
    assert.ok(manager.getRemainingTime() < 0);
  });

  test('stop should clear deadline', () => {
    const manager = DeadlineManager.getInstance();
    manager.start(1000);
    manager.stop();

    assert.strictEqual(manager.isDeadlineExceeded(), false);
    assert.strictEqual(manager.getRemainingTime(), 0);
  });
});
