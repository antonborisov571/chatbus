import type { HistoryStore, MessageRecord } from "./types.js";

export class MemoryHistory implements HistoryStore {
  private readonly rooms = new Map<string, MessageRecord[]>();

  constructor(private readonly capacity = 500) {}

  async insertMany(rows: MessageRecord[]): Promise<void> {
    for (const row of rows) {
      let list = this.rooms.get(row.roomId);
      if (!list) {
        list = [];
        this.rooms.set(row.roomId, list);
      }
      list.push(row);
      list.sort((a, b) => a.seq - b.seq);
      if (list.length > this.capacity) list.splice(0, list.length - this.capacity);
    }
  }

  async list(roomId: string, limit: number, before?: number): Promise<MessageRecord[]> {
    const list = this.rooms.get(roomId) ?? [];
    const filtered = before === undefined ? list : list.filter((row) => row.seq < before);
    return filtered.slice(-limit).reverse();
  }
}
