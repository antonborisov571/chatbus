import { describe, expect, it } from "vitest";
import { LocalSeq } from "../src/rooms/seq.js";

describe("LocalSeq", () => {
  it("increments per room independently", async () => {
    const seq = new LocalSeq();
    expect(await seq.next("lobby")).toBe(1);
    expect(await seq.next("lobby")).toBe(2);
    expect(await seq.next("random")).toBe(1);
    expect(await seq.next("lobby")).toBe(3);
  });
});
