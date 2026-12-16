import { describe, expect, it } from "vitest";
import { normalizeBpmRange } from "../src/ui/bpm";

describe("BPM range filter", () => {
  it("orders the pair when the bounds were entered reversed", () => {
    expect(normalizeBpmRange(140, 120)).toEqual({ minBpm: 120, maxBpm: 140 });
    expect(normalizeBpmRange(120, 140)).toEqual({ minBpm: 120, maxBpm: 140 });
  });

  it("fills a missing bound", () => {
    expect(normalizeBpmRange(null, 100)).toEqual({ minBpm: 1, maxBpm: 100 });
    expect(normalizeBpmRange(128, null)).toEqual({ minBpm: 128, maxBpm: 300 });
    expect(normalizeBpmRange(null, null)).toEqual({ minBpm: 1, maxBpm: 300 });
  });
});
