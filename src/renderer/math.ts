import type { ParamValue } from '../contracts/types'
export const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n))
export function numberParam(params:Readonly<Record<string,ParamValue>>,key:string,fallback:number,min=0,max=1):number {
  const n=params[key];return typeof n==='number'&&Number.isFinite(n)?clamp(n,min,max):fallback
}
export function colorParam(params:Readonly<Record<string,ParamValue>>,key:string,fallback:string):string {
  const n=params[key];return typeof n==='string'&&/^#[0-9a-f]{6}$/i.test(n)?n:fallback
}
/** Unsigned, indexed deterministic hash. Stable regardless of draw ordering/time. */
export function hash01(seed:number,index:number,channel:number):number {
  let x=(seed>>>0)^Math.imul((index+1)>>>0,0x9e3779b1)^Math.imul((channel+1)>>>0,0x85ebca6b)
  x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);x^=x>>>15
  return (x>>>0)/4294967296
}
export const fract=(v:number)=>v-Math.floor(v)
