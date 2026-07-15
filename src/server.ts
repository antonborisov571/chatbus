import Fastify, { type FastifyInstance } from "fastify";
import websocket from "@fastify/websocket";
import { Redis } from "ioredis";
import { z } from "zod";
import { loadConfig, type AppConfig } from "./config.js";
import { createBus } from "./bus/index.js";
import { RoomRegistry } from "./rooms/registry.js";
import { LocalSeq, RedisSeq, type SeqAllocator } from "./rooms/seq.js";
import { createPresence } from "./presence/index.js";
import { HistoryQueue } from "./history/queue.js";
import { MemoryHistory } from "./history/memory.js";
import { createPrismaHistory, PrismaHistory } from "./history/prisma.js";
import type { HistoryStore } from "./history/types.js";
import { issueToken, verifyToken } from "./auth.js";
import { ConnectionHub } from "./ws/connection.js";

const authBodySchema = z.object({
  username: z.string().min(1).max(32).regex(/^[\w.-]+$/),
});

const historyParamsSchema = z.object({
  id: z.string().min(1).max(128),
});

const historyQuerySchema = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export async function buildServer(config: AppConfig): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: "info" } });

  const redis = config.redisUrl
    ? new Redis(config.redisUrl, { maxRetriesPerRequest: 2, enableOfflineQueue: true })
    : null;
  if (redis) {
    redis.on("error", (error) => {
      app.log.warn({ err: error }, "redis error");
    });
  }

  const registry = new RoomRegistry();
  const bus = createBus(config.kafkaBrokers, config.nodeId);
  const presence = createPresence(redis);
  const seq: SeqAllocator = redis ? new RedisSeq(redis) : new LocalSeq();
  const store: HistoryStore = config.databaseUrl
    ? createPrismaHistory(config.databaseUrl)
    : new MemoryHistory();
  const history = new HistoryQueue(store, {
    flushMs: config.historyFlushMs,
    batchSize: config.historyBatchSize,
    onError: (error) => {
      app.log.error({ err: error }, "history flush failed");
    },
  });
  const hub = new ConnectionHub({
    registry,
    bus,
    presence,
    seq,
    history,
    config,
    log: app.log,
  });

  bus.subscribe((event) => {
    registry.dispatch(event);
  });
  await bus.start();
  hub.start();

  await app.register(websocket, { options: { maxPayload: 65536 } });

  app.get("/health", async () => ({
    status: "ok",
    node: config.nodeId,
    connections: hub.size,
    rooms: registry.roomCount(),
  }));

  app.post("/auth/token", async (request, reply) => {
    const body = authBodySchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: "username must match ^[\\w.-]{1,32}$" });
    }
    return { token: issueToken(body.data.username, config.jwtSecret) };
  });

  app.get("/rooms/:id/history", async (request, reply) => {
    const params = historyParamsSchema.safeParse(request.params);
    const query = historyQuerySchema.safeParse(request.query);
    if (!params.success || !query.success) {
      return reply.code(400).send({ error: "invalid room id or pagination params" });
    }
    await history.flush();
    const messages = await store.list(params.data.id, query.data.limit, query.data.before);
    return {
      room: params.data.id,
      messages: messages.map((message) => ({
        id: message.id,
        author: message.author,
        body: message.body,
        sentAt: message.sentAt.toISOString(),
        seq: message.seq,
      })),
      nextBefore: messages.at(-1)?.seq ?? null,
    };
  });

  app.get("/ws", { websocket: true }, (socket, request) => {
    const token = (request.query as Record<string, unknown>).token;
    const userId = typeof token === "string" ? verifyToken(token, config.jwtSecret) : null;
    if (!userId) {
      socket.close(4401, "unauthorized");
      return;
    }
    hub.accept(socket, userId);
  });

  app.addHook("onClose", async () => {
    await hub.stop();
    await history.stop();
    await bus.stop();
    await presence.stop();
    if (redis) redis.disconnect();
    if (store instanceof PrismaHistory) await store.disconnect();
  });

  return app;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await buildServer(config);
  await app.listen({ host: config.host, port: config.port });
  app.log.info({ node: config.nodeId }, "chatbus node started");
  const shutdown = () => {
    void app.close().then(() => {
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
