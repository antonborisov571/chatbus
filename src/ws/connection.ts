import { randomUUID } from "node:crypto";
import type { RawData, WebSocket } from "ws";
import type { FastifyBaseLogger } from "fastify";
import type { MessageBus } from "../bus/types.js";
import type { RoomClient, RoomRegistry } from "../rooms/registry.js";
import type { SeqAllocator } from "../rooms/seq.js";
import type { Presence } from "../presence/types.js";
import type { HistoryQueue } from "../history/queue.js";
import type { AppConfig } from "../config.js";
import { TokenBucket } from "../ratelimit.js";
import {
  encodeServerMessage,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from "./protocol.js";

class Connection implements RoomClient {
  readonly connId = randomUUID();
  readonly rooms = new Set<string>();
  alive = true;

  private readonly queue: string[] = [];
  private sending = false;

  constructor(
    readonly userId: string,
    private readonly socket: WebSocket,
  ) {}

  deliver(frame: ServerMessage): void {
    this.queue.push(encodeServerMessage(frame));
    this.drain();
  }

  ping(): void {
    this.socket.ping();
  }

  terminate(): void {
    this.socket.terminate();
  }

  close(code: number, reason: string): void {
    this.socket.close(code, reason);
  }

  private drain(): void {
    if (this.sending || this.socket.readyState !== this.socket.OPEN) return;
    const data = this.queue.shift();
    if (data === undefined) return;
    this.sending = true;
    this.socket.send(data, () => {
      this.sending = false;
      this.drain();
    });
  }
}

export interface HubDeps {
  registry: RoomRegistry;
  bus: MessageBus;
  presence: Presence;
  seq: SeqAllocator;
  history: HistoryQueue;
  config: AppConfig;
  log: FastifyBaseLogger;
}

export class ConnectionHub {
  private readonly connections = new Set<Connection>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(private readonly deps: HubDeps) {}

  get size(): number {
    return this.connections.size;
  }

  start(): void {
    this.heartbeatTimer = setInterval(() => {
      this.sweep();
    }, this.deps.config.heartbeatIntervalMs);
    this.heartbeatTimer.unref();
  }

  async stop(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const conn of this.connections) conn.close(1001, "server shutdown");
  }

  accept(socket: WebSocket, userId: string): void {
    const conn = new Connection(userId, socket);
    const bucket = new TokenBucket(
      this.deps.config.rateLimitBurst,
      this.deps.config.rateLimitPerSec,
    );
    this.connections.add(conn);
    this.deps.log.info({ connId: conn.connId, userId }, "connection opened");
    socket.on("pong", () => {
      conn.alive = true;
    });
    socket.on("message", (raw: RawData) => {
      void this.handleMessage(conn, bucket, raw.toString());
    });
    socket.on("close", () => {
      void this.handleClose(conn);
    });
    socket.on("error", (error) => {
      this.deps.log.warn({ err: error, connId: conn.connId }, "socket error");
    });
  }

  private sweep(): void {
    for (const conn of this.connections) {
      if (!conn.alive) {
        this.deps.log.info({ connId: conn.connId }, "reaping dead connection");
        conn.terminate();
        continue;
      }
      conn.alive = false;
      conn.ping();
      if (conn.rooms.size > 0) {
        this.deps.presence.heartbeat([...conn.rooms], conn.userId).catch((error) => {
          this.deps.log.warn({ err: error }, "presence heartbeat failed");
        });
      }
    }
  }

  private async handleMessage(
    conn: Connection,
    bucket: TokenBucket,
    raw: string,
  ): Promise<void> {
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      conn.deliver({ type: "error", code: "bad_message", reason: parsed.reason });
      return;
    }
    try {
      await this.route(conn, bucket, parsed.message);
    } catch (error) {
      this.deps.log.error({ err: error, connId: conn.connId }, "message handling failed");
      conn.deliver({ type: "error", code: "internal", reason: "internal error" });
    }
  }

  private async route(
    conn: Connection,
    bucket: TokenBucket,
    message: ClientMessage,
  ): Promise<void> {
    switch (message.type) {
      case "join":
        await this.handleJoin(conn, message.room);
        return;
      case "leave":
        await this.handleLeave(conn, message.room);
        return;
      case "send":
        await this.handleSend(conn, bucket, message);
        return;
      case "typing":
        await this.handleTyping(conn, message.room);
        return;
    }
  }

  private async handleJoin(conn: Connection, room: string): Promise<void> {
    if (conn.rooms.has(room)) {
      conn.deliver({ type: "error", code: "already_joined", reason: `already in ${room}` });
      return;
    }
    conn.rooms.add(room);
    this.deps.registry.join(room, conn);
    await this.deps.presence.join(room, conn.userId);
    const users = await this.deps.presence.snapshot(room);
    conn.deliver({ type: "joined", room });
    conn.deliver({ type: "presence", room, users });
    await this.deps.bus.publish(room, {
      kind: "presence",
      room,
      origin: this.deps.config.nodeId,
      joined: [conn.userId],
      left: [],
    });
  }

  private async handleLeave(conn: Connection, room: string): Promise<void> {
    if (!conn.rooms.delete(room)) {
      conn.deliver({ type: "error", code: "not_joined", reason: `not in ${room}` });
      return;
    }
    this.deps.registry.leave(room, conn);
    await this.deps.presence.leave(room, conn.userId);
    conn.deliver({ type: "left", room });
    await this.deps.bus.publish(room, {
      kind: "presence",
      room,
      origin: this.deps.config.nodeId,
      joined: [],
      left: [conn.userId],
    });
  }

  private async handleSend(
    conn: Connection,
    bucket: TokenBucket,
    message: Extract<ClientMessage, { type: "send" }>,
  ): Promise<void> {
    if (!conn.rooms.has(message.room)) {
      conn.deliver({ type: "error", code: "not_joined", reason: `not in ${message.room}` });
      return;
    }
    if (!bucket.take()) {
      conn.deliver({ type: "error", code: "rate_limited", reason: "message rate exceeded" });
      return;
    }
    const seq = await this.deps.seq.next(message.room);
    const sentAt = new Date();
    conn.deliver({ type: "ack", room: message.room, cid: message.cid, seq });
    this.deps.history.push({
      id: randomUUID(),
      roomId: message.room,
      author: conn.userId,
      body: message.body,
      sentAt,
      seq,
    });
    await this.deps.bus.publish(message.room, {
      kind: "message",
      room: message.room,
      origin: this.deps.config.nodeId,
      senderConn: conn.connId,
      seq,
      author: conn.userId,
      body: message.body,
      sentAt: sentAt.toISOString(),
    });
  }

  private async handleTyping(conn: Connection, room: string): Promise<void> {
    if (!conn.rooms.has(room)) return;
    await this.deps.bus.publish(room, {
      kind: "typing",
      room,
      origin: this.deps.config.nodeId,
      senderConn: conn.connId,
      author: conn.userId,
    });
  }

  private async handleClose(conn: Connection): Promise<void> {
    this.connections.delete(conn);
    const rooms = this.deps.registry.leaveAll(conn);
    this.deps.log.info({ connId: conn.connId, userId: conn.userId }, "connection closed");
    for (const room of rooms) {
      await this.deps.presence.leave(room, conn.userId);
      await this.deps.bus.publish(room, {
        kind: "presence",
        room,
        origin: this.deps.config.nodeId,
        joined: [],
        left: [conn.userId],
      });
    }
  }
}
