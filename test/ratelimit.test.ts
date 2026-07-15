import { describe, expect, it } from "vitest";
import { TokenBucket } from "../src/ratelimit.js";

describe("TokenBucket", () => {
  it("allows bursts up to capacity", () => {
    let now = 0;
    const bucket = new TokenBucket(3, 1, () => now);
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
  });

  it("refills over time at the configured rate", () => {
    let now = 0;
    const bucket = new TokenBucket(2, 1, () => now);
    bucket.take();
    bucket.take();
    expect(bucket.take()).toBe(false);
    now = 1000;
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
  });

  it("never exceeds capacity after a long idle period", () => {
    let now = 0;
    const bucket = new TokenBucket(2, 5, () => now);
    now = 60000;
    expect(bucket.available).toBe(2);
  });

  it("accumulates fractional refills", () => {
    let now = 0;
    const bucket = new TokenBucket(1, 1, () => now);
    bucket.take();
    now = 500;
    expect(bucket.take()).toBe(false);
    now = 1000;
    expect(bucket.take()).toBe(true);
  });
});
