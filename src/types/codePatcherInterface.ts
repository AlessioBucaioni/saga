export interface CodePatcherInterface {
  retryHealing(reason: string): Promise<void> | void;
  applyPatch(code: string): Promise<void> | void;
  applyPatchToFile(filePath: string, newCode: string): Promise<void> | void;
  handleLlmResponseValidation(code: string): Promise<void> | void;
}
