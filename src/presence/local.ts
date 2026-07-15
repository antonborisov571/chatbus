import type { Presence } from "./types.js";

export class LocalPresence implements Presence {
  private readonly rooms = new Map<string, Map<string, number>>();

  async join(room: string, userId: string): Promise<void> {
    let members = this.rooms.get(room);
    if (!members) {
      members = new Map();
      this.rooms.set(room, members);
    }
    members.set(userId, (members.get(userId) ?? 0) + 1);
  }

  async leave(room: string, userId: string): Promise<void> {
    const members = this.rooms.get(room);
    if (!members) return;
    const count = members.get(userId);
    if (count === undefined) return;
    if (count <= 1) members.delete(userId);
    else members.set(userId, count - 1);
    if (members.size === 0) this.rooms.delete(room);
  }

  async heartbeat(_rooms: string[], _userId: string): Promise<void> {}

  async snapshot(room: string): Promise<string[]> {
    return [...(this.rooms.get(room)?.keys() ?? [])];
  }

  async stop(): Promise<void> {
    this.rooms.clear();
  }
}
