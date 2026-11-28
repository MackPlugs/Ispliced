import { describe, expect, it } from "vitest";
import {
  clippedSamples, peakOf, shouldTrimLeadingDelay, trailingContentEnd,
} from "../src/splice/audioTrim";

const DELAY = 1105;

function channel(values: number[]) {
  return [Float32Array.from(values)];
}

describe("leading encoder delay", () => {
  it("trims when the delay window is clearly quieter than the audio after it", () => {
    const samples = new Float32Array(DELAY * 2).fill(0);
    samples.fill(0.5, DELAY);
    expect(shouldTrimLeadingDelay([samples])).toBe(true);
  });

  it("keeps the start when audio already begins there", () => {
    const samples = new Float32Array(DELAY * 2).fill(0.5);
    expect(shouldTrimLeadingDelay([samples])).toBe(false);
  });

  it("does not trim an entirely silent clip", () => {
    expect(shouldTrimLeadingDelay([new Float32Array(DELAY * 2)])).toBe(false);
  });
});

describe("trailing content", () => {
  it("finds the last audible sample plus a short tail", () => {
    const samples = new Float32Array(1000);
    samples.fill(0.5, 0, 500);
    expect(trailingContentEnd([samples], 1000)).toBe(505);
  });

  it("returns zero for silence", () => {
    expect(trailingContentEnd([new Float32Array(1000)], 44100)).toBe(0);
  });
});

describe("peak helpers", () => {
  it("measures the peak inside a range", () => {
    expect(peakOf(channel([-0.5, 0.8, -1.2]), 0, 3)).toBeCloseTo(1.2);
    expect(peakOf(channel([0, 0.8, 0.2]), 1, 3)).toBeCloseTo(0.8);
  });

  it("counts samples above full scale", () => {
    expect(clippedSamples(channel([0, 1, -1, 1.1, -1.2]), 0, 5)).toBe(2);
  });
});
