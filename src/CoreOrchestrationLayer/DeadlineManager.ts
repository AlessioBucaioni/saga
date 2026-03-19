export class DeadlineManager {
  private static instance: DeadlineManager;
  private deadline: number | null = null;

  private constructor() {}

  public static getInstance(): DeadlineManager {
    if (!DeadlineManager.instance) {
      DeadlineManager.instance = new DeadlineManager();
    }
    return DeadlineManager.instance;
  }

  public start(timeoutMs: number): void {
    this.deadline = Date.now() + timeoutMs;
  }

  public isDeadlineExceeded(): boolean {
    if (this.deadline === null) {
      return false;
    }
    return Date.now() > this.deadline;
  }

  public getRemainingTime(): number {
    if (this.deadline === null) {
      return 0;
    }
    return this.deadline - Date.now();
  }

  public stop(): void {
    this.deadline = null;
  }
}
