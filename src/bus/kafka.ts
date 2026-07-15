import { Kafka, logLevel, type Consumer, type Producer } from "kafkajs";
import type { BusEvent, BusHandler, MessageBus } from "./types.js";

export const CHATBUS_TOPIC = "chatbus.events";

export class KafkaBus implements MessageBus {
  private readonly producer: Producer;
  private readonly consumer: Consumer;
  private handlers: BusHandler[] = [];

  constructor(brokers: string[], nodeId: string) {
    const kafka = new Kafka({
      clientId: `chatbus-${nodeId}`,
      brokers,
      logLevel: logLevel.WARN,
      retry: { initialRetryTime: 300, retries: 8 },
    });
    this.producer = kafka.producer({ allowAutoTopicCreation: true });
    this.consumer = kafka.consumer({
      groupId: `chatbus-node-${nodeId}`,
      allowAutoTopicCreation: true,
    });
  }

  async start(): Promise<void> {
    await this.producer.connect();
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: CHATBUS_TOPIC, fromBeginning: false });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) return;
        const event = JSON.parse(message.value.toString()) as BusEvent;
        for (const handler of this.handlers) handler(event);
      },
    });
  }

  async stop(): Promise<void> {
    await this.consumer.disconnect();
    await this.producer.disconnect();
  }

  async publish(room: string, event: BusEvent): Promise<void> {
    await this.producer.send({
      topic: CHATBUS_TOPIC,
      messages: [{ key: room, value: JSON.stringify(event) }],
    });
  }

  subscribe(handler: BusHandler): void {
    this.handlers.push(handler);
  }
}
