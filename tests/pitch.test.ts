import { describe, expect, it } from "vitest";
import { MUSIC_KEYS, semitoneShift } from "../src/ui/pitch";

describe("preview pitch shift", () => {
  it("moves to the target key by the shortest route", () => {
    expect(semitoneShift("C", "C")).toBe(0);
    expect(semitoneShift("C", "D")).toBe(2);
    expect(semitoneShift("C", "B")).toBe(-1);
    expect(semitoneShift("B", "C")).toBe(1);
    expect(semitoneShift("C#", "C")).toBe(-1);
  });

  it("does nothing when either key is unknown", () => {
    expect(semitoneShift(null, "C")).toBe(0);
    expect(semitoneShift("C", null)).toBe(0);
    expect(semitoneShift("H", "C")).toBe(0);
  });

  it("lists all twelve keys", () => {
    expect(MUSIC_KEYS).toHaveLength(12);
  });
});
