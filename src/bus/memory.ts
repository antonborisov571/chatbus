import type { BusEvent, BusHandler, MessageBus } from "./types.js";

export class InMemoryBus implements MessageBus {
  private handlers: BusHandler[] = [];

  async start(): Promise<void> {}

  async stop(): Promise<void> {
    this.handlers = [];
  }

  async publish(_room: string, event: BusEvent): Promise<void> {
    for (const handler of this.handlers) handler(event);
  }

  subscribe(handler: BusHandler): void {
    this.handlers.push(handler);
  }
}
