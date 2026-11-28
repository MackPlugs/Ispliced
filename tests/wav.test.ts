import { describe, expect, it } from "vitest";
import { encodeWav } from "../src/splice/wav";

function chunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = new Map<string, { offset: number; size: number }>();
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    found.set(id, { offset: offset + 8, size });
    offset += 8 + size + (size & 1);
  }

  return { found, view };
}

function text(bytes: Uint8Array, start: number, length: number) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

describe("WAV encoding", () => {
  it("writes 24-bit stereo PCM with a loop and INFO metadata", () => {
    const left = Float32Array.from([0, 0.5, -0.5, 1]);
    const right = Float32Array.from([0, -0.5, 0.5, -1]);
    const wav = encodeWav([left, right], {
      sampleRate: 44100,
      loop: true,
      metadata: { name: "Test", pack: "Pack", comment: "Cmin · 120 BPM", software: "Ispliced" },
    });
    const { found, view } = chunks(wav);

    expect(text(wav, 0, 4)).toBe("RIFF");
    expect(text(wav, 8, 4)).toBe("WAVE");
    expect(view.getUint16(found.get("fmt ")!.offset + 2, true)).toBe(2);
    expect(view.getUint32(found.get("fmt ")!.offset + 4, true)).toBe(44100);
    expect(view.getUint16(found.get("fmt ")!.offset + 14, true)).toBe(24);
    expect(found.get("data")!.size).toBe(4 * 2 * 3);

    const smpl = found.get("smpl")!;
    expect(smpl.size).toBe(60);
    expect(view.getUint32(smpl.offset + 48, true)).toBe(3);

    const list = found.get("LIST")!;
    const info = text(wav, list.offset, list.size);
    expect(info).toContain("INFO");
    expect(info).toContain("INAM");
    expect(info).toContain("Test");
    expect(info).toContain("Pack");
    expect(info).toContain("120 BPM");
  });

  it("writes 16-bit PCM on request", () => {
    const wav = encodeWav([Float32Array.from([0, 1, -1])], { sampleRate: 48000, bitDepth: 16 });
    const { found, view } = chunks(wav);
    expect(view.getUint32(found.get("fmt ")!.offset + 4, true)).toBe(48000);
    expect(view.getUint16(found.get("fmt ")!.offset + 14, true)).toBe(16);
    expect(found.get("data")!.size).toBe(3 * 1 * 2);
    expect(found.has("smpl")).toBe(false);
    expect(found.has("LIST")).toBe(false);
  });

  it("pads an odd data chunk before the next chunk", () => {
    const wav = encodeWav([Float32Array.from([0.25])], { sampleRate: 44100, loop: true });
    const { found } = chunks(wav);
    expect(found.get("data")!.size).toBe(3);
    expect(found.get("smpl")!.size).toBe(60);
  });

  it("clamps samples above full scale", () => {
    const wav = encodeWav([Float32Array.from([2, -2])], { sampleRate: 44100 });
    const { found } = chunks(wav);
    const data = found.get("data")!;
    expect([...wav.subarray(data.offset, data.offset + 6)]).toEqual([
      0xff, 0xff, 0x7f, 0x00, 0x00, 0x80,
    ]);
  });
});
