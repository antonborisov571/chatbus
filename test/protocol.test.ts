import { describe, expect, it } from "vitest";
import {
  encodeServerMessage,
  parseClientMessage,
  serverMessageSchema,
} from "../src/ws/protocol.js";

describe("parseClientMessage", () => {
  it("parses a join frame", () => {
    const result = parseClientMessage(JSON.stringify({ type: "join", room: "lobby" }));
    expect(result).toEqual({ ok: true, message: { type: "join", room: "lobby" } });
  });

  it("parses a send frame with client id", () => {
    const result = parseClientMessage(
      JSON.stringify({ type: "send", room: "lobby", cid: "c1", body: "hello" }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.message).toMatchObject({ type: "send", cid: "c1", body: "hello" });
    }
  });

  it("rejects malformed json", () => {
    const result = parseClientMessage("{nope");
    expect(result).toEqual({ ok: false, reason: "invalid json" });
  });

  it("rejects unknown frame types", () => {
    const result = parseClientMessage(JSON.stringify({ type: "hack", room: "lobby" }));
    expect(result.ok).toBe(false);
  });

  it("rejects a send frame without cid", () => {
    const result = parseClientMessage(
      JSON.stringify({ type: "send", room: "lobby", body: "hello" }),
    );
    expect(result.ok).toBe(false);
  });

  it("rejects an oversized body", () => {
    const result = parseClientMessage(
      JSON.stringify({ type: "send", room: "lobby", cid: "c1", body: "x".repeat(4001) }),
    );
    expect(result.ok).toBe(false);
  });

  it("rejects room ids with forbidden characters", () => {
    const result = parseClientMessage(JSON.stringify({ type: "join", room: "lob by!" }));
    expect(result.ok).toBe(false);
  });
});

describe("server frames", () => {
  it("encodes an ack frame that satisfies the schema", () => {
    const encoded = encodeServerMessage({ type: "ack", room: "lobby", cid: "c1", seq: 7 });
    expect(serverMessageSchema.parse(JSON.parse(encoded))).toEqual({
      type: "ack",
      room: "lobby",
      cid: "c1",
      seq: 7,
    });
  });

  it("accepts presence diff frames", () => {
    const frame = { type: "presence_diff", room: "lobby", joined: ["ann"], left: [] };
    expect(serverMessageSchema.parse(frame)).toEqual(frame);
  });

  it("rejects server frames with negative seq", () => {
    const frame = { type: "ack", room: "lobby", cid: "c1", seq: -1 };
    expect(serverMessageSchema.safeParse(frame).success).toBe(false);
  });
});
