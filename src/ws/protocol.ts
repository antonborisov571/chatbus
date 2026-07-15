import { z } from "zod";

const room = z.string().min(1).max(128).regex(/^[\w:.-]+$/);
const body = z.string().min(1).max(4000);
const cid = z.string().min(1).max(64);

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("join"), room }),
  z.object({ type: z.literal("leave"), room }),
  z.object({ type: z.literal("send"), room, cid, body }),
  z.object({ type: z.literal("typing"), room }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ack"), room, cid, seq: z.number().int().positive() }),
  z.object({
    type: z.literal("message"),
    room,
    seq: z.number().int().positive(),
    author: z.string(),
    body,
    sentAt: z.string(),
  }),
  z.object({ type: z.literal("joined"), room }),
  z.object({ type: z.literal("left"), room }),
  z.object({ type: z.literal("typing"), room, author: z.string() }),
  z.object({ type: z.literal("presence"), room, users: z.array(z.string()) }),
  z.object({
    type: z.literal("presence_diff"),
    room,
    joined: z.array(z.string()),
    left: z.array(z.string()),
  }),
  z.object({ type: z.literal("error"), code: z.string(), reason: z.string() }),
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;

export type ParseResult =
  | { ok: true; message: ClientMessage }
  | { ok: false; reason: string };

export function parseClientMessage(raw: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "invalid json" };
  }
  const parsed = clientMessageSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    return { ok: false, reason: issue ? `${path}${issue.message}` : "invalid message" };
  }
  return { ok: true, message: parsed.data };
}

export function encodeServerMessage(message: ServerMessage): string {
  return JSON.stringify(message);
}
