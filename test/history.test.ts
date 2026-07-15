import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryQueue } from "../src/history/queue.js";
import { MemoryHistory } from "../src/history/memory.js";
import type { HistoryStore, MessageRecord } from "../src/history/types.js";

function record(seq: number, room = "lobby"): MessageRecord {
  return {
    id: `id-${room}-${seq}`,
    roomId: room,
    author: "ann",
    body: `msg ${seq}`,
    sentAt: new Date(1700000000000 + seq),
    seq,
  };
}

describe("HistoryQueue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("batches rows into a single insert after the flush interval", async () => {
    const insertMany = vi.fn().mockResolvedValue(undefined);
    const store: HistoryStore = { insertMany, list: vi.fn() };
    const queue = new HistoryQueue(store, { flushMs: 100, batchSize: 10 });

    queue.push(record(1));
    queue.push(record(2));
    queue.push(record(3));
    expect(insertMany).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    expect(insertMany).toHaveBeenCalledTimes(1);
    expect(insertMany).toHaveBeenCalledWith([record(1), record(2), record(3)]);
  });

  it("flushes immediately when the batch size is reached", async () => {
    const insertMany = vi.fn().mockResolvedValue(undefined);
    const store: HistoryStore = { insertMany, list: vi.fn() };
    const queue = new HistoryQueue(store, { flushMs: 10000, batchSize: 2 });

    queue.push(record(1));
    queue.push(record(2));
    await queue.flush();
    expect(insertMany).toHaveBeenCalledTimes(1);
    expect(insertMany.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it("drains pending rows on stop", async () => {
    const insertMany = vi.fn().mockResolvedValue(undefined);
    const store: HistoryStore = { insertMany, list: vi.fn() };
    const queue = new HistoryQueue(store, { flushMs: 10000, batchSize: 100 });

    queue.push(record(1));
    await queue.stop();
    expect(insertMany).toHaveBeenCalledWith([record(1)]);
  });

  it("reports insert failures through onError and keeps working", async () => {
    const failure = new Error("db down");
    const insertMany = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
    const onError = vi.fn();
    const store: HistoryStore = { insertMany, list: vi.fn() };
    const queue = new HistoryQueue(store, { flushMs: 100, batchSize: 10, onError });

    queue.push(record(1));
    await queue.flush();
    expect(onError).toHaveBeenCalledWith(failure);

    queue.push(record(2));
    await queue.flush();
    expect(insertMany).toHaveBeenCalledTimes(2);
  });
});

describe("MemoryHistory", () => {
  it("returns newest messages first with pagination", async () => {
    const store = new MemoryHistory();
    await store.insertMany([record(1), record(2), record(3), record(4)]);

    const page1 = await store.list("lobby", 2);
    expect(page1.map((row) => row.seq)).toEqual([4, 3]);

    const page2 = await store.list("lobby", 2, 3);
    expect(page2.map((row) => row.seq)).toEqual([2, 1]);
  });

  it("evicts oldest rows beyond capacity", async () => {
    const store = new MemoryHistory(2);
    await store.insertMany([record(1), record(2), record(3)]);
    const rows = await store.list("lobby", 10);
    expect(rows.map((row) => row.seq)).toEqual([3, 2]);
  });
});
