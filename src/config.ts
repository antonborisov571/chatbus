import { z } from "zod";

const envSchema = z.object({
  NODE_ID: z.string().min(1).default("local"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(3000),
  JWT_SECRET: z.string().min(1).default("chatbus-dev-secret"),
  KAFKA_BROKERS: z.string().min(1).optional(),
  REDIS_URL: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(30000),
  RATE_LIMIT_BURST: z.coerce.number().positive().default(10),
  RATE_LIMIT_PER_SEC: z.coerce.number().positive().default(5),
  HISTORY_FLUSH_MS: z.coerce.number().int().positive().default(250),
  HISTORY_BATCH_SIZE: z.coerce.number().int().positive().default(200),
});

export interface AppConfig {
  nodeId: string;
  host: string;
  port: number;
  jwtSecret: string;
  kafkaBrokers: string[] | null;
  redisUrl: string | null;
  databaseUrl: string | null;
  heartbeatIntervalMs: number;
  rateLimitBurst: number;
  rateLimitPerSec: number;
  historyFlushMs: number;
  historyBatchSize: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const raw = envSchema.parse(env);
  return {
    nodeId: raw.NODE_ID,
    host: raw.HOST,
    port: raw.PORT,
    jwtSecret: raw.JWT_SECRET,
    kafkaBrokers: raw.KAFKA_BROKERS
      ? raw.KAFKA_BROKERS.split(",").map((broker) => broker.trim()).filter(Boolean)
      : null,
    redisUrl: raw.REDIS_URL ?? null,
    databaseUrl: raw.DATABASE_URL ?? null,
    heartbeatIntervalMs: raw.HEARTBEAT_INTERVAL_MS,
    rateLimitBurst: raw.RATE_LIMIT_BURST,
    rateLimitPerSec: raw.RATE_LIMIT_PER_SEC,
    historyFlushMs: raw.HISTORY_FLUSH_MS,
    historyBatchSize: raw.HISTORY_BATCH_SIZE,
  };
}
