import { beforeEach, expect, it, vi } from "vitest";
import { SpliceSample, SpliceSamplePack } from "../src/splice/api";
import { savePackSample } from "../src/splice/saveSample";

const mocks = vi.hoisted(() => ({ load: vi.fn(), exportWav: vi.fn(), write: vi.fn() }));

vi.mock("@tauri-apps/api/path", () => ({ join: async (...parts: string[]) => parts.join("/") }));
vi.mock("../src/native", () => ({
  IS_WINDOWS: true,
  WINDOWS_MAX_PATH: 259,
  writeSampleFile: mocks.write,
}));
vi.mock("../src/splice/sampleAudio", () => ({ loadSampleAudio: mocks.load }));
vi.mock("../src/splice/export", () => ({ decodeToWav: mocks.exportWav }));
vi.mock("../src/splice/wavMetadata", () => ({
  sampleWavMetadata: () => ({ name: "test.wav", pack: "Pack" }),
}));

const pack = {
  uuid: "pack",
  name: "Pack",
  permalink_base_url: "",
  files: [],
} as SpliceSamplePack;

const sample = {
  uuid: "sample",
  name: "Pack/test.wav",
  tags: [],
  files: [],
  parents: { items: [pack] },
  bpm: 120,
  chord_type: "minor",
  duration: 10000,
  instrument: "drums",
  key: "C",
  asset_category_slug: "loop",
} as SpliceSample;

let decoded: Uint8Array;
let encoded: Uint8Array;

beforeEach(() => {
  vi.clearAllMocks();
  decoded = new Uint8Array([1, 2, 3]);
  encoded = new Uint8Array([9, 8, 7]);
  mocks.load.mockResolvedValue(decoded);
  mocks.exportWav.mockResolvedValue({ wav: encoded, stats: {} });
  mocks.write.mockResolvedValue(undefined);
});

it("converts the cached preview and writes it atomically with metadata", async () => {
  await savePackSample(sample, "Pack/test.wav", "C:/Samples", true);

  expect(mocks.load).toHaveBeenCalledWith(sample);
  expect(mocks.exportWav).toHaveBeenCalledWith(decoded, 10000, {
    trimMode: "safe",
    loop: true,
    metadata: { name: "test.wav", pack: "Pack" },
    bitDepth: 24,
  });
  expect(mocks.write).toHaveBeenCalledWith("C:/Samples", "Pack/test.wav", encoded, { atomic: true });
});

it("disables delay trimming when the user turns it off", async () => {
  await savePackSample(sample, "Pack/test.wav", "C:/Samples", false);

  expect(mocks.exportWav.mock.calls[0][2]).toMatchObject({ trimMode: "off" });
});

it("rejects an overlong Windows path before downloading", async () => {
  await expect(
    savePackSample(sample, "a".repeat(260) + ".wav", "C:/Samples", true),
  ).rejects.toThrow("path is too long");
  expect(mocks.load).not.toHaveBeenCalled();
});

it("propagates a preview download failure", async () => {
  mocks.load.mockRejectedValue(new Error("preview download failed"));

  await expect(savePackSample(sample, "Pack/test.wav", "C:/Samples", true))
    .rejects.toThrow("preview download failed");
  expect(mocks.write).not.toHaveBeenCalled();
});
