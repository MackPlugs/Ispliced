import type { MPEGDecoder } from "mpg123-decoder";

export type DecodedMp3 = {
  channelData: Float32Array[];
  sampleRate: number;
  samplesDecoded: number;
  errors: string[];
};

let decoderPromise: Promise<MPEGDecoder> | null = null;
let queue: Promise<void> = Promise.resolve();

async function createDecoder(): Promise<MPEGDecoder> {
  const { MPEGDecoder } = await import("mpg123-decoder");
  const instance = new MPEGDecoder({ enableGapless: true });
  await instance.ready;
  return instance;
}

function decoder(): Promise<MPEGDecoder> {
  decoderPromise ??= createDecoder();
  return decoderPromise;
}

/**
 * Decodes an unscrambled preview with mpg123 instead of the platform webview
 * decoder. The result is the same on Windows, macOS and Linux, and gapless
 * metadata is honoured when a preview carries it.
 */
export function decodeMp3(mp3: Uint8Array): Promise<DecodedMp3> {
  const job = queue.then(async () => {
    const instance = await decoder();

    try {
      const result = instance.decode(mp3);
      if (result.samplesDecoded === 0) {
        throw new Error("The MP3 preview could not be decoded.");
      }

      return {
        channelData: result.channelData,
        sampleRate: result.sampleRate,
        samplesDecoded: result.samplesDecoded,
        errors: result.errors.map(error => error.message),
      };
    } finally {
      await instance.reset();
    }
  });

  queue = job.then(() => undefined, () => undefined);
  return job;
}
