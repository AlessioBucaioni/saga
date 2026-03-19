export interface LlmClient {
  call(prompt: string, timeoutMs: number): Promise<string>;
}
