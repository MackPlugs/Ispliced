import { SpliceSample, SpliceSamplePack } from "./api";
import { WavMetadata } from "./wav";

/** Describes a sample for the WAV INFO chunk. */
export function sampleWavMetadata(sample: SpliceSample, pack: SpliceSamplePack | undefined): WavMetadata {
  const name = sample.name.split(/[/\\]/).pop() ?? sample.uuid;
  const key = sample.key == null
    ? ""
    : `${sample.key}${sample.chord_type === "major" ? "maj" : sample.chord_type === "minor" ? "min" : ""}`;
  const bpm = sample.bpm == null ? "" : `${sample.bpm} BPM`;

  return {
    name,
    pack: pack?.name ?? "",
    comment: [key, bpm, sample.instrument ?? ""].filter(Boolean).join(" · "),
    software: "Ispliced",
  };
}
