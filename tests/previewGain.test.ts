import { describe, expect, it } from "vitest";
import { previewGain } from "../src/ui/previewGain";

describe("quiet preview boost", () => {
  it("lifts quiet samples towards full scale", () => {
    expect(previewGain(0.45, true)).toBeCloseTo(2, 5);
    expect(previewGain(0.9, true)).toBe(1);
    expect(previewGain(1, true)).toBe(1);
  });

  it("caps the boost and never attenuates", () => {
    expect(previewGain(0.01, true)).toBe(8);
    expect(previewGain(0, true)).toBe(1);
    expect(previewGain(Number.NaN, true)).toBe(1);
  });

  it("does nothing when turned off", () => {
    expect(previewGain(0.1, false)).toBe(1);
  });
});
