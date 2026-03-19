import { CodeContext } from '../../types/codeContext';
import { LlmProviderId } from '../../types/ConfigurationManager/LlmConfiguration';
import { RuntimeErrorEvent } from '../../types/runtimeEvents';

import { composeSelfHealingPrompt } from './promptComposer/composeSelfHealingPrompt';

export function buildLlmPromptWithInputs(
  event: RuntimeErrorEvent,
  context: CodeContext,
  provider?: LlmProviderId,
): { system: string; user: string } {
  return composeSelfHealingPrompt({
    event,
    context,
    includeRuntimeInputs: true,
    provider,
  });
}
