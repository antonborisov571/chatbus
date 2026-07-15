export interface Presence {
  join(room: string, userId: string): Promise<void>;
  leave(room: string, userId: string): Promise<void>;
  heartbeat(rooms: string[], userId: string): Promise<void>;
  snapshot(room: string): Promise<string[]>;
  stop(): Promise<void>;
}
