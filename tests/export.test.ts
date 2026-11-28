import { readFileSync } from "node:fs";
import * as wav from "node-wav";
import { describe, expect, it } from "vitest";
import { decodeToWav, leadingTrimSamples } from "../src/splice/export";

function fixture(name: string) {
  return new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
}

const options = {
  trimMode: "safe" as const,
  loop: true,
  metadata: { name: "Loop", pack: "Pack", comment: "Cmin · 120 BPM" },
};

function rms(data: Float32Array, start: number, end: number) {
  let sum = 0;
  for (let index = start; index < end; index++) sum += data[index] * data[index];
  return Math.sqrt(sum / (end - start));
}

function containsAscii(bytes: Uint8Array, text: string) {
  return Buffer.from(bytes).toString("latin1").includes(text);
}

function fmtBits(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint16(34, true);
}

describe("preview export", () => {
  it("skips the fixed delay when gapless metadata is present or trimming is off", () => {
    const samples = new Float32Array(3000).fill(0.5);
    expect(leadingTrimSamples([samples], "safe", true)).toBe(0);
    expect(leadingTrimSamples([samples], "off", false)).toBe(0);
  });

  it("applies the fixed delay only to a genuinely quiet start", () => {
    const samples = new Float32Array(3000).fill(0);
    samples.fill(0.5, 1105);
    expect(leadingTrimSamples([samples], "safe", false)).toBe(1105);
  });

  it("exports a 44.1 kHz stereo preview at its catalogue duration", async () => {
    const result = await decodeToWav(fixture("loop-44100-stereo-nohdr.mp3"), 2000, options);
    const audio = wav.decode(result.wav);

    expect(result.stats).toMatchObject({
      sampleRate: 44100,
      channels: 2,
      startTrim: 1105,
      outputSamples: 88200,
      hasGaplessHeader: false,
      truncated: false,
      clippedSamples: 0,
    });
    expect(result.stats.padding).toBeGreaterThan(0);
    expect(audio.sampleRate).toBe(44100);
    expect(audio.channelData).toHaveLength(2);
    expect(audio.channelData[0]).toHaveLength(88200);
    expect(rms(audio.channelData[0], 0, 1000)).toBeGreaterThan(0.1);
    expect(fmtBits(result.wav)).toBe(24);
  });

  it("keeps the native rate for 48 kHz and MPEG2 previews", async () => {
    const high = await decodeToWav(fixture("loop-48000-stereo-nohdr.mp3"), 2000, options);
    expect(high.stats.sampleRate).toBe(48000);
    expect(high.stats.outputSamples).toBe(96000);

    const low = await decodeToWav(fixture("loop-22050-stereo-nohdr.mp3"), 1000, options);
    expect(low.stats.sampleRate).toBe(22050);
    expect(low.stats.outputSamples).toBe(22050);
  });

  it("trims a one-shot to its own duration", async () => {
    const result = await decodeToWav(fixture("one-shot-44100-nohdr.mp3"), 250, options);
    expect(result.stats.startTrim).toBe(1105);
    expect(result.stats.outputSamples).toBe(11025);
    expect(wav.decode(result.wav).channelData[0]).toHaveLength(11025);
  });

  it("writes loop and INFO chunks for loops", async () => {
    const result = await decodeToWav(fixture("loop-44100-stereo-nohdr.mp3"), 2000, options);
    expect(containsAscii(result.wav, "smpl")).toBe(true);
    expect(containsAscii(result.wav, "LIST")).toBe(true);
    expect(containsAscii(result.wav, "INAM")).toBe(true);
    expect(containsAscii(result.wav, "Pack")).toBe(true);
  });

  it("keeps the whole decoded file when trimming is off", async () => {
    const result = await decodeToWav(fixture("loop-44100-stereo-nohdr.mp3"), 2000, {
      ...options,
      trimMode: "off",
    });

    expect(result.stats.startTrim).toBe(0);
    expect(result.stats.outputSamples).toBe(result.stats.decodedSamples);
    expect(wav.decode(result.wav).channelData[0]).toHaveLength(result.stats.decodedSamples);
  });

  it("falls back to trailing-silence trimming without a duration", async () => {
    const result = await decodeToWav(fixture("loop-44100-stereo-nohdr.mp3"), 0, options);
    expect(result.stats.startTrim).toBe(1105);
    expect(result.stats.outputSamples).toBeGreaterThan(0);
    expect(result.stats.outputSamples).toBeLessThanOrEqual(result.stats.decodedSamples);
  });
});
