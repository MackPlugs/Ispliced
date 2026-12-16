// Runs as an AudioWorklet source string: two overlapping delay-line taps
// crossfaded with sin² weights shift the pitch while the tempo stays the same.
const PROCESSOR = `
class PitchShifterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: "semitones", defaultValue: 0, minValue: -24, maxValue: 24 }];
  }
  constructor() {
    super();
    this.window = 2048;
    this.bufferSize = 8192;
    this.mask = this.bufferSize - 1;
    this.buffers = [];
    this.writeIndex = 0;
    this.phase = 0;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (output.length === 0) return true;

    const semitones = parameters.semitones;
    const channels = output.length;
    if (this.buffers.length !== channels) {
      this.buffers = Array.from({ length: channels }, () => new Float32Array(this.bufferSize));
    }

    const frames = output[0].length;
    for (let i = 0; i < frames; i++) {
      const semis = semitones.length > 1 ? semitones[i] : semitones[0];
      const bypass = !Number.isFinite(semis) || Math.abs(semis) < 0.0001;
      if (!bypass) {
        const ratio = Math.pow(2, semis / 12);
        this.phase += (1 - ratio) / this.window;
        this.phase -= Math.floor(this.phase);
      }

      const index = this.writeIndex;
      for (let c = 0; c < channels; c++) {
        const source = input[c] || input[0];
        const sample = source ? source[i] : 0;
        const buffer = this.buffers[c];
        buffer[index] = sample;

        if (bypass) {
          output[c][i] = sample;
          continue;
        }

        let value = 0;
        for (let head = 0; head < 2; head++) {
          const p = this.phase + head * 0.5;
          const frac = p - Math.floor(p);
          const gain = Math.sin(Math.PI * frac) ** 2;
          const readPos = index - frac * this.window;
          const i0 = Math.floor(readPos);
          const t = readPos - i0;
          const a = buffer[i0 & this.mask];
          const b = buffer[(i0 + 1) & this.mask];
          value += (a + (b - a) * t) * gain;
        }
        output[c][i] = value;
      }
      this.writeIndex = (index + 1) & this.mask;
    }
    return true;
  }
}
registerProcessor("pitch-shifter", PitchShifterProcessor);
`;

/** Creates the pitch-shifting node, or returns null when worklets aren't supported. */
export async function createPitchShifter(context: BaseAudioContext): Promise<AudioWorkletNode | null> {
  if (context.audioWorklet == null) return null;

  const url = URL.createObjectURL(new Blob([PROCESSOR], { type: "application/javascript" }));
  try {
    await context.audioWorklet.addModule(url);
    return new AudioWorkletNode(context, "pitch-shifter", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
    });
  } catch (error) {
    console.error("pitch shifter unavailable:", error);
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
