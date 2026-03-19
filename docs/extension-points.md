# Extension Points Guide

This guide explains where to extend the plugin for new providers, languages, and prompts.

## 1. Add a New LLM Provider

Main files:

- `src/types/ConfigurationManager/LlmConfiguration.ts`
- `src/AdapterLayer/llm/providers/`
- `src/AdapterLayer/llm/llmClientFactory.ts`
- `src/AdapterLayer/llm/validateLlmProviderConfiguration.ts`
- `src/PresentationLayer/CommandHandler.ts`

Steps:

1. Add provider id and defaults in `LlmConfiguration.ts`.
2. Add model list in `AVAILABLE_MODELS_BY_PROVIDER`.
3. Implement provider client factory in `src/AdapterLayer/llm/providers/`.
4. Register factory in `llmClientFactory.ts`.
5. Add provider-specific validation fields.
6. Expose provider fields in webview config (already supports per-provider visibility).

## 2. Add a New Language Runtime

Main files:

- `src/BusinessLogicLayer/execution/runtime/executionCommandTemplates.ts`
- `src/BusinessLogicLayer/execution/runtime/spawnProcess.ts`
- `src/BusinessLogicLayer/execution/pythonExecutionManager.ts`
- `src/utils/languageUtils.ts`

Steps:

1. Add a command template for language ID.
2. Add compile/runtime error heuristics if needed.
3. Ensure runtime exception parsing is supported for that language.
4. Verify stop conditions:
   - compile/build failures should stop healing
   - only runtime exceptions should trigger LLM calls

## 3. Customize Prompting by Language + Provider

Main files:

- `src/BusinessLogicLayer/llm/promptComposer/languagePromptProfiles.ts`
- `src/BusinessLogicLayer/llm/promptComposer/providerPromptProfiles.ts`
- `src/BusinessLogicLayer/llm/promptComposer/composeSelfHealingPrompt.ts`

Current model:

- language profile: style/context specific to source language
- provider profile: formatting hints specific to LLM/provider
- composer: merges both while keeping a consistent functional contract

Recommended rule:

- Keep output schema stable (so patch application does not break).
- Put style/tone constraints in profiles, not in orchestration logic.
