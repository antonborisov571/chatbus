import { PrismaClient } from "@prisma/client";
import type { HistoryStore, MessageRecord } from "./types.js";

export class PrismaHistory implements HistoryStore {
  constructor(private readonly prisma: PrismaClient) {}

  async insertMany(rows: MessageRecord[]): Promise<void> {
    await this.prisma.message.createMany({
      data: rows.map((row) => ({
        id: row.id,
        roomId: row.roomId,
        author: row.author,
        body: row.body,
        sentAt: row.sentAt,
        seq: BigInt(row.seq),
      })),
      skipDuplicates: true,
    });
  }

  async list(roomId: string, limit: number, before?: number): Promise<MessageRecord[]> {
    const rows = await this.prisma.message.findMany({
      where: before === undefined ? { roomId } : { roomId, seq: { lt: BigInt(before) } },
      orderBy: { seq: "desc" },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      roomId: row.roomId,
      author: row.author,
      body: row.body,
      sentAt: row.sentAt,
      seq: Number(row.seq),
    }));
  }

  async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
  }
}

export function createPrismaHistory(databaseUrl: string): PrismaHistory {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  return new PrismaHistory(prisma);
}
