/** Reusable deterministic radix-2 FFT. No third-party runtime or allocations per frame. */
export class Radix2Fft {
  readonly size: number;
  readonly real: Float64Array;
  readonly imag: Float64Array;
  private readonly bitReverse: Uint32Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  constructor(size: number) {
    if (!Number.isInteger(size) || size < 2 || (size & (size - 1)) !== 0) throw new RangeError('FFT size must be a power of two');
    this.size = size;
    this.real = new Float64Array(size);
    this.imag = new Float64Array(size);
    this.bitReverse = new Uint32Array(size);
    const bits = Math.log2(size);
    for (let i = 0; i < size; i++) {
      let n = i, reversed = 0;
      for (let j = 0; j < bits; j++) { reversed = (reversed << 1) | (n & 1); n >>>= 1; }
      this.bitReverse[i] = reversed;
    }
    this.cos = new Float64Array(size / 2); this.sin = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) {
      const a = -2 * Math.PI * i / size;
      this.cos[i] = Math.cos(a); this.sin[i] = Math.sin(a);
    }
  }
  /** Load a centered window; zero-pad outside audio bounds, as for export endpoints. */
  transformWindow(samples: Float32Array, center: number, window: Float64Array): void {
    const N = this.size, start = center - (N >>> 1), re = this.real, im = this.imag;
    for (let n = 0; n < N; n++) {
      const i = start + n, v = i >= 0 && i < samples.length ? samples[i]! : 0;
      const k = this.bitReverse[n]!; re[k] = v * window[n]!; im[k] = 0;
    }
    for (let length = 2; length <= N; length *= 2) {
      const half = length >>> 1, stride = N / length;
      for (let block = 0; block < N; block += length) {
        for (let j = 0; j < half; j++) {
          const a = block + j, b = a + half, w = j * stride;
          const cr = this.cos[w]!, ci = this.sin[w]!;
          const xr = re[b]! * cr - im[b]! * ci, xi = re[b]! * ci + im[b]! * cr;
          re[b] = re[a]! - xr; im[b] = im[a]! - xi;
          re[a] = re[a]! + xr; im[a] = im[a]! + xi;
        }
      }
    }
  }
}
export function hannWindow(size: number): Float64Array {
  const window = new Float64Array(size);
  for (let n = 0; n < size; n++) window[n] = 0.5 * (1 - Math.cos(2 * Math.PI * n / size));
  return window;
}
