import type { Redis } from "ioredis";
import type { Presence } from "./types.js";

export class RedisPresence implements Presence {
  constructor(
    private readonly redis: Redis,
    private readonly ttlMs = 90000,
  ) {}

  private key(room: string): string {
    return `chatbus:presence:${room}`;
  }

  async join(room: string, userId: string): Promise<void> {
    await this.redis.zadd(this.key(room), Date.now(), userId);
  }

  async leave(room: string, userId: string): Promise<void> {
    await this.redis.zrem(this.key(room), userId);
  }

  async heartbeat(rooms: string[], userId: string): Promise<void> {
    if (rooms.length === 0) return;
    const now = Date.now();
    const pipeline = this.redis.pipeline();
    for (const room of rooms) pipeline.zadd(this.key(room), now, userId);
    await pipeline.exec();
  }

  async snapshot(room: string): Promise<string[]> {
    const oldest = Date.now() - this.ttlMs;
    await this.redis.zremrangebyscore(this.key(room), 0, oldest);
    return this.redis.zrangebyscore(this.key(room), oldest, "+inf");
  }

  async stop(): Promise<void> {}
}
