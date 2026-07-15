import { describe, expect, it } from "vitest";
import { InMemoryBus } from "../src/bus/memory.js";
import { RoomRegistry, type RoomClient } from "../src/rooms/registry.js";
import type { ServerMessage } from "../src/ws/protocol.js";

function fakeClient(connId: string, userId: string): RoomClient & { frames: ServerMessage[] } {
  const frames: ServerMessage[] = [];
  return {
    connId,
    userId,
    frames,
    deliver(frame) {
      frames.push(frame);
    },
  };
}

describe("RoomRegistry with InMemoryBus", () => {
  it("fans a published message out to local members except the sender", async () => {
    const registry = new RoomRegistry();
    const bus = new InMemoryBus();
    bus.subscribe((event) => registry.dispatch(event));

    const ann = fakeClient("conn-a", "ann");
    const bob = fakeClient("conn-b", "bob");
    registry.join("lobby", ann);
    registry.join("lobby", bob);

    await bus.publish("lobby", {
      kind: "message",
      room: "lobby",
      origin: "node-a",
      senderConn: "conn-a",
      seq: 1,
      author: "ann",
      body: "hi",
      sentAt: new Date().toISOString(),
    });

    expect(ann.frames).toHaveLength(0);
    expect(bob.frames).toEqual([
      expect.objectContaining({ type: "message", room: "lobby", seq: 1, author: "ann", body: "hi" }),
    ]);
  });

  it("does not deliver events to members of other rooms", async () => {
    const registry = new RoomRegistry();
    const bus = new InMemoryBus();
    bus.subscribe((event) => registry.dispatch(event));

    const ann = fakeClient("conn-a", "ann");
    const bob = fakeClient("conn-b", "bob");
    registry.join("lobby", ann);
    registry.join("random", bob);

    await bus.publish("lobby", {
      kind: "typing",
      room: "lobby",
      origin: "node-a",
      senderConn: "conn-x",
      author: "someone",
    });

    expect(ann.frames).toHaveLength(1);
    expect(bob.frames).toHaveLength(0);
  });

  it("delivers presence diffs to every local member", async () => {
    const registry = new RoomRegistry();
    const bus = new InMemoryBus();
    bus.subscribe((event) => registry.dispatch(event));

    const ann = fakeClient("conn-a", "ann");
    const bob = fakeClient("conn-b", "bob");
    registry.join("lobby", ann);
    registry.join("lobby", bob);

    await bus.publish("lobby", {
      kind: "presence",
      room: "lobby",
      origin: "node-b",
      joined: ["kate"],
      left: [],
    });

    const expected = { type: "presence_diff", room: "lobby", joined: ["kate"], left: [] };
    expect(ann.frames).toEqual([expected]);
    expect(bob.frames).toEqual([expected]);
  });

  it("stops delivering after leave and cleans up empty rooms", async () => {
    const registry = new RoomRegistry();
    const bus = new InMemoryBus();
    bus.subscribe((event) => registry.dispatch(event));

    const ann = fakeClient("conn-a", "ann");
    registry.join("lobby", ann);
    expect(registry.leave("lobby", ann)).toBe(true);
    expect(registry.roomCount()).toBe(0);

    await bus.publish("lobby", {
      kind: "presence",
      room: "lobby",
      origin: "node-a",
      joined: ["x"],
      left: [],
    });

    expect(ann.frames).toHaveLength(0);
  });

  it("removes a client from every room via leaveAll", () => {
    const registry = new RoomRegistry();
    const ann = fakeClient("conn-a", "ann");
    registry.join("lobby", ann);
    registry.join("random", ann);
    expect(registry.leaveAll(ann).sort()).toEqual(["lobby", "random"]);
    expect(registry.members("lobby")).toHaveLength(0);
    expect(registry.members("random")).toHaveLength(0);
  });
});
