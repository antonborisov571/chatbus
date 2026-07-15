import type { BusEvent } from "../bus/types.js";
import type { ServerMessage } from "../ws/protocol.js";

export interface RoomClient {
  connId: string;
  userId: string;
  deliver(frame: ServerMessage): void;
}

export class RoomRegistry {
  private readonly rooms = new Map<string, Set<RoomClient>>();

  join(room: string, client: RoomClient): boolean {
    let members = this.rooms.get(room);
    if (!members) {
      members = new Set();
      this.rooms.set(room, members);
    }
    if (members.has(client)) return false;
    members.add(client);
    return true;
  }

  leave(room: string, client: RoomClient): boolean {
    const members = this.rooms.get(room);
    if (!members || !members.delete(client)) return false;
    if (members.size === 0) this.rooms.delete(room);
    return true;
  }

  leaveAll(client: RoomClient): string[] {
    const left: string[] = [];
    for (const [room, members] of this.rooms) {
      if (members.delete(client)) {
        left.push(room);
        if (members.size === 0) this.rooms.delete(room);
      }
    }
    return left;
  }

  members(room: string): RoomClient[] {
    return [...(this.rooms.get(room) ?? [])];
  }

  roomCount(): number {
    return this.rooms.size;
  }

  dispatch(event: BusEvent): void {
    const members = this.rooms.get(event.room);
    if (!members || members.size === 0) return;
    switch (event.kind) {
      case "message": {
        const frame: ServerMessage = {
          type: "message",
          room: event.room,
          seq: event.seq,
          author: event.author,
          body: event.body,
          sentAt: event.sentAt,
        };
        for (const member of members) {
          if (member.connId !== event.senderConn) member.deliver(frame);
        }
        return;
      }
      case "typing": {
        const frame: ServerMessage = {
          type: "typing",
          room: event.room,
          author: event.author,
        };
        for (const member of members) {
          if (member.connId !== event.senderConn) member.deliver(frame);
        }
        return;
      }
      case "presence": {
        const frame: ServerMessage = {
          type: "presence_diff",
          room: event.room,
          joined: event.joined,
          left: event.left,
        };
        for (const member of members) member.deliver(frame);
        return;
      }
    }
  }
}
