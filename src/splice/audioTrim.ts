import { MP3_START_DELAY } from "./decoder";

/** How much quieter the encoder-delay window must be than the audio after it. */
const TRIM_RMS_RATIO = 0.1;
const SILENCE_THRESHOLD = 1e-4;
const TRAILING_TAIL_SECONDS = 0.005;

/** RMS of one channel range, used to decide whether the fixed delay is padding. */
function rms(channels: Float32Array[], start: number, end: number) {
  let sum = 0;
  let count = 0;

  for (const channel of channels) {
    const from = Math.max(0, start);
    const to = Math.min(channel.length, end);
    for (let index = from; index < to; index++) {
      sum += channel[index] * channel[index];
      count++;
    }
  }

  return count === 0 ? 0 : Math.sqrt(sum / count);
}

/**
 * The fixed 1,105-sample delay is only safe when it really is padding. Compare
 * it with the following window so a decoder that already trimmed gaplessly is
 * left alone instead of losing the first 25 ms of the sample.
 */
export function shouldTrimLeadingDelay(channels: Float32Array[], delay = MP3_START_DELAY) {
  if (channels.length === 0) return false;

  const before = rms(channels, 0, delay);
  const after = rms(channels, delay, delay * 2);
  if (after <= 0) return false;

  return before <= after * TRIM_RMS_RATIO;
}

/** Last sample that is louder than the silence floor, plus a short natural tail. */
export function trailingContentEnd(channels: Float32Array[], sampleRate: number) {
  let last = -1;

  for (const channel of channels) {
    for (let index = channel.length - 1; index >= 0; index--) {
      if (Math.abs(channel[index]) > SILENCE_THRESHOLD) {
        last = Math.max(last, index);
        break;
      }
    }
  }

  if (last < 0) return 0;
  return Math.min(channels[0]?.length ?? 0, last + 1 + Math.round(sampleRate * TRAILING_TAIL_SECONDS));
}

export function peakOf(channels: Float32Array[], start: number, end: number) {
  let peak = 0;

  for (const channel of channels) {
    const to = Math.min(channel.length, end);
    for (let index = Math.max(0, start); index < to; index++) {
      peak = Math.max(peak, Math.abs(channel[index]));
    }
  }

  return peak;
}

export function clippedSamples(channels: Float32Array[], start: number, end: number) {
  let clipped = 0;

  for (const channel of channels) {
    const to = Math.min(channel.length, end);
    for (let index = Math.max(0, start); index < to; index++) {
      if (Math.abs(channel[index]) > 1) clipped++;
    }
  }

  return clipped;
}
