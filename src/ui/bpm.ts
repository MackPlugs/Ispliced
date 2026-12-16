export type BpmFilterType = "exact" | "range";

export interface BpmFilter {
  minBpm?: number;
  maxBpm?: number;
  bpm?: string;
}

const FILTER_MIN_BPM = 1;
const FILTER_MAX_BPM = 300;

/** Orders a range pair, as the BPM inputs don't stop the user entering it reversed. */
export function normalizeBpmRange(minBpm: number | null, maxBpm: number | null) {
  const low = minBpm ?? FILTER_MIN_BPM;
  const high = maxBpm ?? FILTER_MAX_BPM;
  return low <= high
    ? { minBpm: low, maxBpm: high }
    : { minBpm: high, maxBpm: low };
}
