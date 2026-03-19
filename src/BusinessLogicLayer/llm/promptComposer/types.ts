import { CodeContext } from '../../../types/codeContext';
import { LlmProviderId } from '../../../types/ConfigurationManager/LlmConfiguration';
import { RuntimeErrorEvent } from '../../../types/runtimeEvents';

export interface PromptComposerOptions {
  event: RuntimeErrorEvent;
  context: CodeContext;
  includeRuntimeInputs: boolean;
  provider?: LlmProviderId;
}

export interface PromptComposerResult {
  system: string;
  user: string;
}
