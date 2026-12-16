/**
 * Gain to lift a quiet preview close to full scale: never above the cap and
 * never attenuating a sample that's already loud enough.
 */
const TARGET_PEAK = 0.9;
const MAX_BOOST = 8; // about +18 dB

export function previewGain(peak: number, enabled: boolean) {
  if (!enabled || !Number.isFinite(peak) || peak <= 0) return 1;
  return Math.min(MAX_BOOST, Math.max(1, TARGET_PEAK / peak));
}
