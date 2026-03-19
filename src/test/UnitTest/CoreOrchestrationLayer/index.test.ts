import * as assert from 'assert';

import * as CoreOrchestrationLayer from '../../../CoreOrchestrationLayer';

suite('CoreOrchestrationLayer index Test Suite', () => {
  test('should export all modules', () => {
    assert.ok(CoreOrchestrationLayer);
    assert.ok(CoreOrchestrationLayer.HealingProcessManager);
    assert.ok(CoreOrchestrationLayer.SelfHealingCoordinator);
    assert.ok(CoreOrchestrationLayer.DeadlineManager);
    assert.ok(CoreOrchestrationLayer.ConfigurationManager);
  });
});
