export type BusEvent =
  | {
      kind: "message";
      room: string;
      origin: string;
      senderConn: string;
      seq: number;
      author: string;
      body: string;
      sentAt: string;
    }
  | {
      kind: "typing";
      room: string;
      origin: string;
      senderConn: string;
      author: string;
    }
  | {
      kind: "presence";
      room: string;
      origin: string;
      joined: string[];
      left: string[];
    };

export type BusHandler = (event: BusEvent) => void;

export interface MessageBus {
  start(): Promise<void>;
  stop(): Promise<void>;
  publish(room: string, event: BusEvent): Promise<void>;
  subscribe(handler: BusHandler): void;
}
