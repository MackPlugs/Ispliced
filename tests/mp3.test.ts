import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findFirstFrame, getMp3SampleRate } from "../src/splice/decoder";
import { hasGaplessHeader } from "../src/splice/mp3";

function fixture(name: string) {
  return new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
}

function frameWith(marker: string) {
  const bytes = new Uint8Array(64);
  bytes.set([0xff, 0xfb, 0x90, 0x64], 0); // MPEG1 Layer III, 44.1 kHz
  bytes.set(new TextEncoder().encode(marker), 4);
  return bytes;
}

describe("MP3 frame inspection", () => {
  it("reads the native rate from fixtures", () => {
    expect(getMp3SampleRate(fixture("loop-44100-stereo-nohdr.mp3"))).toBe(44100);
    expect(getMp3SampleRate(fixture("loop-48000-stereo-nohdr.mp3"))).toBe(48000);
    expect(getMp3SampleRate(fixture("loop-22050-stereo-nohdr.mp3"))).toBe(22050);
  });

  it("skips an ID3v2 tag before the first frame", () => {
    const bytes = new Uint8Array(32);
    bytes.set(new TextEncoder().encode("ID3"), 0);
    bytes[3] = 3;
    bytes.set([0xff, 0xfb, 0x90, 0x64], 10);
    expect(findFirstFrame(bytes)?.offset).toBe(10);
  });

  it("recognises Xing and Info gapless headers", () => {
    expect(hasGaplessHeader(frameWith("Xing"))).toBe(true);
    expect(hasGaplessHeader(frameWith("Info"))).toBe(true);
  });

  it("does not treat a lone LAME marker as gapless metadata", () => {
    expect(hasGaplessHeader(frameWith("LAME"))).toBe(false);
    expect(hasGaplessHeader(fixture("lame-marker-44100.mp3"))).toBe(false);
  });

  it("reports no header for the production-style fixtures", () => {
    expect(hasGaplessHeader(fixture("loop-44100-stereo-nohdr.mp3"))).toBe(false);
    expect(hasGaplessHeader(fixture("loop-48000-stereo-nohdr.mp3"))).toBe(false);
    expect(hasGaplessHeader(fixture("one-shot-44100-nohdr.mp3"))).toBe(false);
  });
});
