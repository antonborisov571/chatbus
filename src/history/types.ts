export interface MessageRecord {
  id: string;
  roomId: string;
  author: string;
  body: string;
  sentAt: Date;
  seq: number;
}

export interface HistoryStore {
  insertMany(rows: MessageRecord[]): Promise<void>;
  list(roomId: string, limit: number, before?: number): Promise<MessageRecord[]>;
}
