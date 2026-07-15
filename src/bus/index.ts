import { InMemoryBus } from "./memory.js";
import { KafkaBus } from "./kafka.js";
import type { MessageBus } from "./types.js";

export function createBus(brokers: string[] | null, nodeId: string): MessageBus {
  if (brokers && brokers.length > 0) return new KafkaBus(brokers, nodeId);
  return new InMemoryBus();
}

export { InMemoryBus } from "./memory.js";
export { KafkaBus, CHATBUS_TOPIC } from "./kafka.js";
export type { BusEvent, BusHandler, MessageBus } from "./types.js";
