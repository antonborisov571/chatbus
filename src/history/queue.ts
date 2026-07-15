import type { HistoryStore, MessageRecord } from "./types.js";

export interface HistoryQueueOptions {
  flushMs: number;
  batchSize: number;
  onError?: (error: unknown) => void;
}

export class HistoryQueue {
  private pending: MessageRecord[] = [];
  private timer: NodeJS.Timeout | null = null;
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly store: HistoryStore,
    private readonly options: HistoryQueueOptions,
  ) {}

  get size(): number {
    return this.pending.length;
  }

  push(row: MessageRecord): void {
    this.pending.push(row);
    if (this.pending.length >= this.options.batchSize) {
      void this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => {
        void this.flush();
      }, this.options.flushMs);
      this.timer.unref?.();
    }
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending.length === 0) {
      await this.chain;
      return;
    }
    const batch = this.pending;
    this.pending = [];
    this.chain = this.chain.then(async () => {
      try {
        await this.store.insertMany(batch);
      } catch (error) {
        this.options.onError?.(error);
      }
    });
    await this.chain;
  }

  async stop(): Promise<void> {
    await this.flush();
  }
}
