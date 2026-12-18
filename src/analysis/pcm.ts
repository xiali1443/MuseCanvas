import { ANALYSIS_RATE, MAX_ANALYSIS_SECONDS, MAX_PCM_BYTES } from './constants.js';

export type Waveform = { min: Float32Array; max: Float32Array; stepSec: number };
export function validatePCM(channels: readonly Float32Array[], rate: number): number {
  if (!Number.isFinite(rate) || rate < 8_000 || rate > 192_000) throw new RangeError('Unsupported PCM sample rate');
  if (channels.length < 1 || channels.length > 2) throw new RangeError('Only mono or stereo music is supported');
  const length = channels[0]?.length ?? 0;
  if (!length || channels.some(x => x.length !== length)) throw new RangeError('Empty PCM or unequal channels');
  if (length / rate > MAX_ANALYSIS_SECONDS) throw new RangeError(`Audio too long (maximum ${MAX_ANALYSIS_SECONDS}s)`);
  if (length * channels.length * Float32Array.BYTES_PER_ELEMENT > MAX_PCM_BYTES) throw new RangeError('Decoded PCM exceeds local memory budget');
  return length / rate;
}

const PHASES = 128, TAPS = 48;
function sinc(x: number): number { return Math.abs(x) < 1e-10 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x); }
function phaseTable(sourceRate: number, destRate: number): Float64Array {
  // Windowed-sinc bandlimited interpolation, cutoff below minimum Nyquist.
  // Precompute fractional phases to avoid evaluating sin/cos for every sample.
  const fc = 0.46 * Math.min(1, destRate / sourceRate), out = new Float64Array(PHASES * TAPS);
  for (let p = 0; p < PHASES; p++) {
    let sum = 0;
    for (let k = 0; k < TAPS; k++) {
      const x = k - (TAPS / 2 - 1) - p / PHASES;
      const t = x / (TAPS / 2);
      const window = Math.abs(t) <= 1 ? 0.42 + 0.5 * Math.cos(Math.PI * t) + 0.08 * Math.cos(2 * Math.PI * t) : 0;
      const v = 2 * fc * sinc(2 * fc * x) * window;
      out[p * TAPS + k] = v; sum += v;
    }
    for (let k = 0; k < TAPS; k++) out[p * TAPS + k] = out[p * TAPS + k]! / sum;
  }
  return out;
}

/** Preserve stereo for FFT power averaging (anti-phase stereo must not vanish). */
export function resamplePCM(channels: readonly Float32Array[], sourceRate: number, destRate = ANALYSIS_RATE, check?: () => void): Float32Array[] {
  validatePCM(channels, sourceRate);
  if (!Number.isFinite(destRate) || destRate < 8_000 || destRate > 96_000) throw new RangeError('Invalid destination rate');
  if (sourceRate === destRate) {
    return channels.map(channel => {
      const result = new Float32Array(channel.length);
      for (let i = 0; i < channel.length; i++) { if ((i & 0x7ffff) === 0) check?.(); result[i] = Number.isFinite(channel[i]) ? channel[i]! : 0; }
      return result;
    });
  }
  const length = Math.max(1, Math.round(channels[0]!.length * destRate / sourceRate));
  const weights = phaseTable(sourceRate, destRate), result = channels.map(() => new Float32Array(length)), step = sourceRate / destRate;
  for (let i = 0; i < length; i++) {
    if ((i & 0x7fff) === 0) check?.();
    const pos = i * step;
    let center = Math.floor(pos), phase = Math.round((pos - center) * PHASES);
    if (phase === PHASES) { phase = 0; center++; }
    const start = center - (TAPS / 2 - 1), offset = phase * TAPS;
    for (let c = 0; c < channels.length; c++) {
      const input = channels[c]!; let y = 0;
      for (let k = 0; k < TAPS; k++) {
        const j = start + k;
        // Use zero padding at ends, not extension of last sample into silence.
        const x = j >= 0 && j < input.length ? input[j]! : 0;
        y += (Number.isFinite(x) ? x : 0) * weights[offset + k]!;
      }
      result[c]![i] = y;
    }
  }
  return result;
}

/** Waveform is min/max of actual decoded PCM, not synthesized bars. */
export function extractWaveform(channels: readonly Float32Array[], sampleRate: number, points = 2048): Waveform {
  const duration = validatePCM(channels, sampleRate);
  const length = channels[0]!.length;
  const count = Math.max(1, Math.min(length, Math.trunc(Number.isFinite(points) ? points : 2048), 8192));
  const min = new Float32Array(count), max = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * length / count), end = Math.floor((i + 1) * length / count);
    let lo = Infinity, hi = -Infinity;
    for (const c of channels) {
      for (let j = start; j < end; j++) {
        const x = Number.isFinite(c[j]) ? c[j]! : 0;
        if (x < lo) lo = x; if (x > hi) hi = x;
      }
    }
    min[i] = Math.max(-1, Math.min(1, lo)); max[i] = Math.max(-1, Math.min(1, hi));
  }
  return { min, max, stepSec: duration / count };
}
