import type { Redis } from "ioredis";
import { LocalPresence } from "./local.js";
import { RedisPresence } from "./redis.js";
import type { Presence } from "./types.js";

export function createPresence(redis: Redis | null): Presence {
  if (redis) return new RedisPresence(redis);
  return new LocalPresence();
}

export { LocalPresence } from "./local.js";
export { RedisPresence } from "./redis.js";
export type { Presence } from "./types.js";
