import {
  clippedSamples, peakOf, shouldTrimLeadingDelay, trailingContentEnd,
} from "./audioTrim";
import { MP3_START_DELAY } from "./decoder";
import { hasGaplessHeader } from "./mp3";
import { decodeMp3 } from "./mp3Decoder";
import { encodeWav, WavMetadata } from "./wav";

export type TrimMode = "safe" | "off";

export type ExportOptions = {
  trimMode: TrimMode;
  loop?: boolean;
  metadata?: WavMetadata;
  bitDepth?: 16 | 24;
};

export type ExportStats = {
  sampleRate: number;
  channels: number;
  decodedSamples: number;
  expectedSamples: number;
  outputSamples: number;
  startTrim: number;
  padding: number;
  hasGaplessHeader: boolean;
  peak: number;
  clippedSamples: number;
  truncated: boolean;
  decodeErrors: string[];
};

export type ExportResult = {
  wav: Uint8Array;
  stats: ExportStats;
};

const DURATION_TOLERANCE_SECONDS = 0.002;

/**
 * Decodes a Splice preview and encodes the PCM WAV written to disk. mpg123 is
 * used instead of the platform webview decoder so exports are the same on every
 * OS; gapless metadata and the fixed Splice delay are both handled.
 */
export async function decodeToWav(
  mp3: Uint8Array,
  durationMs: number,
  options: ExportOptions,
): Promise<ExportResult> {
  const decoded = await decodeMp3(mp3);
  const channels = decoded.channelData;
  const sampleRate = decoded.sampleRate;
  const total = channels[0]?.length ?? 0;
  const gapless = hasGaplessHeader(mp3);

  const expectedSamples = durationMs > 0 ? Math.round((durationMs / 1000) * sampleRate) : 0;
  const startTrim = leadingTrimSamples(channels, options.trimMode, gapless);
  const end = chooseEnd(channels, startTrim, expectedSamples, sampleRate, options.trimMode);

  if (end <= startTrim) {
    throw new Error("The decoded audio is empty.");
  }

  const wav = encodeWav(channels.map(channel => channel.subarray(startTrim, end)), {
    sampleRate,
    bitDepth: options.bitDepth ?? 24,
    loop: options.loop,
    metadata: options.metadata,
  });

  const stats: ExportStats = {
    sampleRate,
    channels: channels.length,
    decodedSamples: total,
    expectedSamples,
    outputSamples: end - startTrim,
    startTrim,
    padding: Math.max(0, total - end),
    hasGaplessHeader: gapless,
    peak: peakOf(channels, startTrim, end),
    clippedSamples: clippedSamples(channels, startTrim, end),
    truncated: isTruncated(total, startTrim, expectedSamples, sampleRate),
    decodeErrors: decoded.errors,
  };

  warnAbout(stats);
  return { wav, stats };
}

export function leadingTrimSamples(
  channels: Float32Array[],
  trimMode: TrimMode,
  gapless: boolean,
) {
  if (trimMode === "off" || gapless) return 0;
  return shouldTrimLeadingDelay(channels) ? MP3_START_DELAY : 0;
}

function chooseEnd(
  channels: Float32Array[],
  start: number,
  expected: number,
  sampleRate: number,
  trimMode: TrimMode,
) {
  const total = channels[0]?.length ?? 0;
  if (trimMode === "off") return total;
  if (expected > 0) return Math.min(total, start + expected);

  const contentEnd = trailingContentEnd(channels, sampleRate);
  return contentEnd > start ? contentEnd : total;
}

function isTruncated(total: number, start: number, expected: number, sampleRate: number) {
  if (expected <= 0) return false;
  return total - start < expected - Math.round(sampleRate * DURATION_TOLERANCE_SECONDS);
}

function warnAbout(stats: ExportStats) {
  if (stats.decodeErrors.length > 0) {
    console.warn("preview decoded with errors:", stats.decodeErrors);
  }
  if (stats.truncated) {
    console.warn("preview is shorter than its catalogue duration", stats);
  }
  if (stats.clippedSamples > 0) {
    console.warn("preview samples exceed 0 dBFS and were clipped", stats);
  }
}
