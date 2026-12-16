// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { normalizeUsage, recordUsage } from "../src/ui/libraryUsage";

describe("library usage history", () => {
  it("keeps only well-formed timestamp entries", () => {
    expect(normalizeUsage({ a: 10, b: "x", c: null, d: Number.NaN })).toEqual({ a: 10 });
    expect(normalizeUsage(null)).toEqual({});
    expect(normalizeUsage([1, 2])).toEqual({});
  });

  it("records a use without mutating the previous log", () => {
    const before = { a: 10 };
    const after = recordUsage(before, "b", 20);

    expect(after).toEqual({ a: 10, b: 20 });
    expect(before).toEqual({ a: 10 });
  });
});
