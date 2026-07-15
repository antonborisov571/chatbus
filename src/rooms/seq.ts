import type { Redis } from "ioredis";

export interface SeqAllocator {
  next(room: string): Promise<number>;
}

export class LocalSeq implements SeqAllocator {
  private readonly counters = new Map<string, number>();

  async next(room: string): Promise<number> {
    const value = (this.counters.get(room) ?? 0) + 1;
    this.counters.set(room, value);
    return value;
  }
}

export class RedisSeq implements SeqAllocator {
  constructor(private readonly redis: Redis) {}

  async next(room: string): Promise<number> {
    return this.redis.incr(`chatbus:seq:${room}`);
  }
}
