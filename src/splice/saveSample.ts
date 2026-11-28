import { join } from "@tauri-apps/api/path";

import { IS_WINDOWS, WINDOWS_MAX_PATH, writeSampleFile } from "../native";
import { SpliceSample } from "./api";
import { cfg } from "../config";
import { decodeToWav } from "./export";
import { loadSampleAudio } from "./sampleAudio";
import { sampleWavMetadata } from "./wavMetadata";

/** Save the same decoded, 24-bit WAV audio used by individual sample exports. */
export async function savePackSample(sample: SpliceSample, relativePath: string, folder: string, trimDelay: boolean) {
  if (IS_WINDOWS && (await join(folder, relativePath)).length > WINDOWS_MAX_PATH) {
    throw new Error("The file path is too long. Choose a shorter sample folder in Settings.");
  }

  const pack = sample.parents.items[0];
  const decoded = await loadSampleAudio(sample);
  const { wav } = await decodeToWav(decoded, sample.duration, {
    trimMode: trimDelay ? "safe" : "off",
    loop: sample.asset_category_slug === "loop",
    metadata: sampleWavMetadata(sample, pack),
    bitDepth: cfg().exportBitDepth,
  });

  await writeSampleFile(folder, relativePath, wav, { atomic: true });
}
