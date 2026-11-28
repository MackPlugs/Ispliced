export type WavMetadata = {
  name?: string;
  pack?: string;
  comment?: string;
  software?: string;
};

export type WavOptions = {
  sampleRate: number;
  /** PCM bit depth. 24-bit is the export default. */
  bitDepth?: 16 | 24;
  /** Adds a forward `smpl` loop covering the whole file. */
  loop?: boolean;
  metadata?: WavMetadata;
};

const DEFAULT_BIT_DEPTH = 24;

/** Encodes float PCM as a RIFF/WAVE file, with optional loop and INFO chunks. */
export function encodeWav(channelData: Float32Array[], options: WavOptions): Uint8Array {
  const channels = channelData.length;
  const samples = channelData[0]?.length ?? 0;
  const bitDepth = options.bitDepth ?? DEFAULT_BIT_DEPTH;
  const bytesPerSample = bitDepth >> 3;
  const blockAlign = channels * bytesPerSample;

  const data = encodePcm(channelData, bitDepth);
  const chunks = [
    fmtChunk(channels, options.sampleRate, blockAlign, bitDepth),
    dataChunk(data),
  ];

  if (options.loop && samples > 0) chunks.push(smplChunk(options.sampleRate, samples));
  if (options.metadata != null) chunks.push(infoChunk(options.metadata));

  return riff(chunks);
}

function encodePcm(channelData: Float32Array[], bitDepth: number) {
  const channels = channelData.length;
  const samples = channelData[0]?.length ?? 0;
  const bytesPerSample = bitDepth >> 3;
  const output = new Uint8Array(samples * channels * bytesPerSample);
  let offset = 0;

  for (let sample = 0; sample < samples; sample++) {
    for (let channel = 0; channel < channels; channel++) {
      const value = clamp(channelData[channel][sample]);

      if (bitDepth === 16) {
        const int = value < 0 ? 0x10000 + Math.round(value * 0x8000) : Math.round(value * 0x7fff);
        output[offset++] = int & 0xff;
        output[offset++] = (int >> 8) & 0xff;
      } else {
        const int = value < 0 ? 0x1000000 + Math.round(value * 0x800000) : Math.round(value * 0x7fffff);
        output[offset++] = int & 0xff;
        output[offset++] = (int >> 8) & 0xff;
        output[offset++] = (int >> 16) & 0xff;
      }
    }
  }

  return output;
}

function clamp(value: number) {
  return Math.max(-1, Math.min(1, value));
}

function fmtChunk(channels: number, sampleRate: number, blockAlign: number, bitDepth: number) {
  const payload = new Uint8Array(16);
  const view = new DataView(payload.buffer);
  view.setUint16(0, 1, true); // integer PCM
  view.setUint16(2, channels, true);
  view.setUint32(4, sampleRate, true);
  view.setUint32(8, sampleRate * blockAlign, true);
  view.setUint16(12, blockAlign, true);
  view.setUint16(14, bitDepth, true);
  return chunk("fmt ", payload);
}

function dataChunk(data: Uint8Array) {
  return chunk("data", data);
}

function smplChunk(sampleRate: number, samples: number) {
  const payload = new Uint8Array(60);
  const view = new DataView(payload.buffer);
  const samplePeriod = Math.round(1_000_000_000 / sampleRate);

  view.setUint32(0, 0, true); // manufacturer
  view.setUint32(4, 0, true); // product
  view.setUint32(8, samplePeriod, true);
  view.setUint32(12, 60, true); // MIDI unity note (C4)
  view.setUint32(16, 0, true); // pitch fraction
  view.setUint32(20, 0, true); // SMPTE format
  view.setUint32(24, 0, true); // SMPTE offset
  view.setUint32(28, 1, true); // one loop
  view.setUint32(32, 0, true); // sampler data

  view.setUint32(36, 0, true); // cue point id
  view.setUint32(40, 0, true); // forward loop
  view.setUint32(44, 0, true); // loop start
  view.setUint32(48, Math.max(0, samples - 1), true); // loop end
  view.setUint32(52, 0, true); // fraction
  view.setUint32(56, 0, true); // play indefinitely

  return chunk("smpl", payload);
}

function infoChunk(metadata: WavMetadata) {
  const entries: [string, string | undefined][] = [
    ["INAM", metadata.name],
    ["IART", metadata.pack],
    ["ICMT", metadata.comment],
    ["ISFT", metadata.software],
  ];

  const parts = entries
    .filter((entry): entry is [string, string] => entry[1] != null && entry[1].trim() !== "")
    .map(([id, value]) => chunk(id, new TextEncoder().encode(`${value}\0`)));
  const payload = concat([ascii("INFO"), ...parts]);

  return chunk("LIST", payload);
}

function chunk(id: string, payload: Uint8Array) {
  const padding = payload.length % 2;
  const output = new Uint8Array(8 + payload.length + padding);
  const view = new DataView(output.buffer);
  output.set(ascii(id), 0);
  view.setUint32(4, payload.length, true);
  output.set(payload, 8);
  return output;
}

function riff(chunks: Uint8Array[]) {
  const body = concat(chunks);
  const output = new Uint8Array(12 + body.length);
  const view = new DataView(output.buffer);

  output.set(ascii("RIFF"), 0);
  view.setUint32(4, 4 + body.length, true);
  output.set(ascii("WAVE"), 8);
  output.set(body, 12);
  return output;
}

function concat(parts: Uint8Array[]) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;

  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }

  return output;
}

function ascii(value: string) {
  return new TextEncoder().encode(value);
}
