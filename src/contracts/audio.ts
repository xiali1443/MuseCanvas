import type { AudioFeatures } from './types'
export const SPECTRUM_BINS=32
export function silentFeatures(time:number):AudioFeatures{
  return {time,energy:0,low:0,mid:0,high:0,onset:0,beatPulse:0,spectrum:new Float32Array(SPECTRUM_BINS)}
}
/** Clamp malformed/nonfinite or stale feature inputs at the renderer boundary. */
export function sanitizeAudioFeatures(input:AudioFeatures,time:number):AudioFeatures {
  const unit=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?Math.max(0,Math.min(1,n)):0
  const bins=Array.from({length:SPECTRUM_BINS},(_,i)=>unit(input.spectrum?.[i]))
  return {time,energy:unit(input.energy),low:unit(input.low),mid:unit(input.mid),high:unit(input.high),onset:unit(input.onset),beatPulse:unit(input.beatPulse),spectrum:bins}
}
