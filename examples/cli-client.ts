import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import WebSocket from "ws";

const base = process.env.CHATBUS_URL ?? "http://localhost:3000";
const username = process.argv[2] ?? `guest-${Math.floor(Math.random() * 1000)}`;
const room = process.argv[3] ?? "lobby";

async function fetchToken(): Promise<string> {
  const response = await fetch(`${base}/auth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username }),
  });
  if (!response.ok) throw new Error(`auth failed: ${response.status}`);
  const data = (await response.json()) as { token: string };
  return data.token;
}

function render(frame: Record<string, unknown>): string | null {
  switch (frame.type) {
    case "joined":
      return `-- joined ${frame.room}`;
    case "left":
      return `-- left ${frame.room}`;
    case "presence":
      return `-- online: ${(frame.users as string[]).join(", ") || "nobody"}`;
    case "presence_diff": {
      const joined = (frame.joined as string[]).map((user) => `+${user}`);
      const left = (frame.left as string[]).map((user) => `-${user}`);
      return `-- presence: ${[...joined, ...left].join(" ")}`;
    }
    case "message":
      return `[${frame.room}] ${frame.author}: ${frame.body}`;
    case "ack":
      return `-- delivered (seq ${frame.seq})`;
    case "typing":
      return `-- ${frame.author} is typing...`;
    case "error":
      return `!! ${frame.code}: ${frame.reason}`;
    default:
      return null;
  }
}

async function main(): Promise<void> {
  const token = await fetchToken();
  const wsUrl = `${base.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(token)}`;
  const socket = new WebSocket(wsUrl);
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: `${username}> ` });

  socket.on("open", () => {
    console.log(`connected to ${base} as ${username}, joining #${room}`);
    socket.send(JSON.stringify({ type: "join", room }));
    rl.prompt();
  });

  socket.on("message", (raw) => {
    const frame = JSON.parse(raw.toString()) as Record<string, unknown>;
    const line = render(frame);
    if (line) {
      process.stdout.write(`\r${line}\n`);
      rl.prompt(true);
    }
  });

  socket.on("close", (code, reason) => {
    console.log(`\ndisconnected: ${code} ${reason.toString()}`);
    process.exit(0);
  });

  socket.on("error", (error) => {
    console.error(`socket error: ${error.message}`);
    process.exit(1);
  });

  rl.on("line", (line) => {
    const text = line.trim();
    if (!text) {
      rl.prompt();
      return;
    }
    if (text === "/quit") {
      socket.close(1000, "bye");
      rl.close();
      return;
    }
    if (text === "/typing") {
      socket.send(JSON.stringify({ type: "typing", room }));
      rl.prompt();
      return;
    }
    socket.send(JSON.stringify({ type: "send", room, cid: randomUUID(), body: text }));
    rl.prompt();
  });

  rl.on("close", () => {
    if (socket.readyState === socket.OPEN) socket.close(1000, "bye");
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
