export class JsonUtils {
  static stripMarkdownFence(raw: string): string {
    // Remove ```json / ``` fences if the model wraps its response
    return raw
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
  }

  static tryParseJson<T>(raw: string): T | null {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
}
