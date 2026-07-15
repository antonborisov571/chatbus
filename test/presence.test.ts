import { describe, expect, it } from "vitest";
import { createPresence, LocalPresence } from "../src/presence/index.js";

describe("createPresence", () => {
  it("falls back to local presence without redis", () => {
    expect(createPresence(null)).toBeInstanceOf(LocalPresence);
  });
});

describe("LocalPresence", () => {
  it("tracks room members", async () => {
    const presence = new LocalPresence();
    await presence.join("lobby", "ann");
    await presence.join("lobby", "bob");
    expect((await presence.snapshot("lobby")).sort()).toEqual(["ann", "bob"]);
  });

  it("keeps a user present while any of their connections remains", async () => {
    const presence = new LocalPresence();
    await presence.join("lobby", "ann");
    await presence.join("lobby", "ann");
    await presence.leave("lobby", "ann");
    expect(await presence.snapshot("lobby")).toEqual(["ann"]);
    await presence.leave("lobby", "ann");
    expect(await presence.snapshot("lobby")).toEqual([]);
  });

  it("scopes membership per room", async () => {
    const presence = new LocalPresence();
    await presence.join("lobby", "ann");
    await presence.join("random", "bob");
    expect(await presence.snapshot("lobby")).toEqual(["ann"]);
    expect(await presence.snapshot("random")).toEqual(["bob"]);
  });

  it("ignores leave for unknown members", async () => {
    const presence = new LocalPresence();
    await presence.leave("lobby", "ghost");
    expect(await presence.snapshot("lobby")).toEqual([]);
  });
});
