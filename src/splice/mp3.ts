import { findFirstFrame } from "./decoder";

const GAPLESS_MARKERS = ["Xing", "Info"];
const GAPLESS_SCAN_BYTES = 2048;

/**
 * Whether the first MPEG frame carries a Xing/Info/LAME gapless header.
 * A gapless decoder already removes the encoder delay, so the fixed Splice
 * delay trim must not be applied twice.
 */
export function hasGaplessHeader(mp3: Uint8Array): boolean {
  const frame = findFirstFrame(mp3);
  if (frame == null) return false;

  const end = Math.min(mp3.length, frame.offset + GAPLESS_SCAN_BYTES);
  return GAPLESS_MARKERS.some(marker => containsAscii(mp3, marker, frame.offset, end));
}

function containsAscii(data: Uint8Array, text: string, start: number, end: number) {
  const first = text.charCodeAt(0);

  for (let index = start; index <= end - text.length; index++) {
    if (data[index] !== first) continue;

    let matched = true;
    for (let offset = 1; offset < text.length; offset++) {
      if (data[index + offset] !== text.charCodeAt(offset)) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }

  return false;
}
