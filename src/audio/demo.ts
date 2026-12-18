/** Original, locally synthesized example music for MuseCanvas (no sampled/third-party
 *  recordings or external data). Deterministic composition: 96 BPM / 12 bars / 30s.
 *  All musical tones and noise are generated from elementary waveforms. */
export const DEMO_MUSIC_KEY='between-tides-v1';
export const DEMO_MUSIC_NAME='潮汐之间 · Between Tides';
export const DEMO_MUSIC_BPM=96;
export const DEMO_MUSIC_DURATION=30;
const TAU=2*Math.PI, rate=24_000, length=DEMO_MUSIC_DURATION*rate, beat=60/DEMO_MUSIC_BPM, bar=beat*4;
const chords:readonly (readonly number[])[]=[[45,52,57,60,64],[41,48,53,57,60],[48,55,60,64,67],[43,50,55,59,62]];
const melody=[0,2,1,3,2,1,4,2];
const hz=(note:number)=>440*2**((note-69)/12);
const shape=(x:number)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
let waveformCache:Uint8Array|undefined;
export function synthesizeDemoPCM():{sampleRate:number;channels:[Float32Array,Float32Array]} {
  const left=new Float32Array(length),right=new Float32Array(length);
  const frequencies=chords.map(chord=>chord.map(hz));
  let rng=0x762e0a91,filteredNoise=0;
  function noise():number{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return (rng>>>0)/2147483648-1;}
  function pad(c:number,time:number,sign:number):number{
    const fs=frequencies[c]!;let sum=0;
    for(let j=1;j<fs.length;j++){
      const f=fs[j]!,phase=0.35*j+sign*.28;
      sum+=Math.sin(TAU*f*time+phase)*.65+Math.sin(TAU*f*1.0018*time+phase)*.22+Math.sin(TAU*f*2*time+phase)*.07;
    }
    return sum/Math.max(1,fs.length-1);
  }
  for(let i=0;i<length;i++){
    const t=i/rate, b=Math.floor(t/bar), chord=b%4, inBar=t-b*bar, previous=(chord+3)%4;
    const transition=b===0?1:shape(inBar/.42), intro=shape(t/2.2), outro=shape((DEMO_MUSIC_DURATION-t)/1.8);
    const section=shape((t-5)/2.5)*shape((27-t)/3.5), drive=.28+.72*section;
    const pulseTime=t%beat,kick=.155*Math.exp(-pulseTime*12)*Math.sin(TAU*(49*pulseTime+36*(1-Math.exp(-15*pulseTime))/15))*Math.min(1,pulseTime/.004)*drive;
    const bassNote=frequencies[chord]![0]!,bass=.12*(Math.sin(TAU*bassNote*t)+.12*Math.sin(TAU*bassNote*2*t))*shape(pulseTime/.045)*Math.exp(-pulseTime*4.2)*drive;
    const stepTime=t%(beat/2), step=Math.floor((t/bar%1)*8)%8;
    const arpFreq=frequencies[chord]![melody[step]!]!*2;
    const pluck=.075*shape(stepTime/.018)*Math.exp(-stepTime*4.8)*(Math.sin(TAU*arpFreq*stepTime)+.14*Math.sin(TAU*arpFreq*2.01*stepTime))*(.7+.3*drive);
    const white=noise();filteredNoise=filteredNoise*.94+white*.06;
    const air=(white-filteredNoise)*.012*Math.exp(-stepTime*42)*shape(stepTime/.004)*section;
    const snare=(Math.floor(t/beat)%4===1||Math.floor(t/beat)%4===3)?(white-filteredNoise)*.021*Math.exp(-pulseTime*25)*shape(pulseTime/.006)*section:0;
    const common=kick+bass+snare;
    const pan=.24*Math.sin(t*1.12);
    const ambient=.17*(.84+.16*Math.sin(t*.82));
    const pL=ambient*(pad(previous,t,-1)*(1-transition)+pad(chord,t,-1)*transition);
    const pR=ambient*(pad(previous,t,1)*(1-transition)+pad(chord,t,1)*transition);
    left[i]=Math.tanh((common+pL+pluck*(1-pan)+air)*1.6)*intro*outro;
    right[i]=Math.tanh((common+pR+pluck*(1+pan)-air*.35)*1.6)*intro*outro;
  }
  return {sampleRate:rate,channels:[left,right]};
}
function wavBytes(channels:readonly Float32Array[],sampleRate:number):Uint8Array{
  const count=channels[0]!.length,n=channels.length,dataBytes=count*n*2,buffer=new ArrayBuffer(44+dataBytes),d=new DataView(buffer);
  const write=(offset:number,text:string)=>{for(let i=0;i<text.length;i++)d.setUint8(offset+i,text.charCodeAt(i));};
  write(0,'RIFF');d.setUint32(4,36+dataBytes,true);write(8,'WAVE');write(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,n,true);d.setUint32(24,sampleRate,true);d.setUint32(28,sampleRate*n*2,true);d.setUint16(32,n*2,true);d.setUint16(34,16,true);write(36,'data');d.setUint32(40,dataBytes,true);
  for(let i=0;i<count;i++)for(let c=0;c<n;c++){const x=Math.max(-1,Math.min(1,channels[c]![i]!));d.setInt16(44+(i*n+c)*2,Math.round(x*(x<0?32768:32767)),true);}
  return new Uint8Array(buffer);
}
/** Lazily generated; no network or AI media calls. A new Blob can be shared between
 *  built-in asset resolver and import workflow; bytes are deterministic per JS engine. */
export function createDemoMusicBlob():Blob{
  if(!waveformCache){const {channels,sampleRate}=synthesizeDemoPCM();waveformCache=wavBytes(channels,sampleRate);}
  return new Blob([waveformCache],{type:'audio/wav'});
}
