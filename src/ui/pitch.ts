import type { MusicKey } from "../splice/entities";

export const MUSIC_KEYS: MusicKey[] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** Semitones to move `from` to `target`, taking the shortest way round (-6…6). */
export function semitoneShift(from: MusicKey | null | undefined, target: MusicKey | null | undefined) {
  if (from == null || target == null) return 0;

  const fromIndex = MUSIC_KEYS.indexOf(from);
  const targetIndex = MUSIC_KEYS.indexOf(target);
  if (fromIndex < 0 || targetIndex < 0) return 0;

  const steps = (targetIndex - fromIndex + 12) % 12;
  return steps > 6 ? steps - 12 : steps;
}
