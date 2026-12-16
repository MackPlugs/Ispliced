// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { writeSampleFile } from "../src/native";

beforeEach(() => {
  invoke.mockReset();
  invoke.mockResolvedValue(undefined);
});

it("sends the WAV as a raw IPC body with encoded path headers", async () => {
  const bytes = new Uint8Array([1, 2, 3]);

  await writeSampleFile("C:\\Samples", "Pack/kick.wav", bytes, { atomic: true });

  expect(invoke).toHaveBeenCalledWith("write_sample_file", bytes, {
    headers: {
      "x-ispliced-base-dir": "C%3A%5CSamples",
      "x-ispliced-relative-path": "Pack%2Fkick.wav",
      "x-ispliced-atomic": "1",
    },
  });
});

it("leaves the atomic header off when an atomic write isn't requested", async () => {
  await writeSampleFile("C:/Samples", "Pack/kick.wav", new Uint8Array([1]));

  const [, , options] = invoke.mock.calls[0];
  expect(options.headers).not.toHaveProperty("x-ispliced-atomic");
});
