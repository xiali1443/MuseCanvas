/** All signals are synthesized for MuseCanvas tests; no third-party recordings. */
export function clickTrack(bpm:number,seconds=16,sampleRate=24000,mode:'soft'|'percussive'='percussive',offset=.31):{channels:Float32Array[];sampleRate:number;onsets:number[]} {
  const n=Math.round(seconds*sampleRate),data=new Float32Array(n),onsets:number[]=[];
  for(let t=offset;t<seconds-.1;t+=60/bpm){
    onsets.push(t);const start=Math.round(t*sampleRate),length=Math.round(sampleRate*.095);
    for(let i=0;i<length&&start+i<n;i++){
      const s=i/sampleRate, attack=Math.min(1,s/.003),release=Math.exp(-s*(mode==='soft'?42:54));
      const signal=mode==='soft'?Math.sin(2*Math.PI*480*s)+.30*Math.sin(2*Math.PI*850*s):Math.sin(2*Math.PI*(110*s-240*s*s))+.35*Math.sin(2*Math.PI*1350*s)+.18*Math.sin(2*Math.PI*5500*s);
      data[start+i]=data[start+i]!+attack*release*signal*.55;
    }
  }
  return {channels:[data],sampleRate,onsets};
}
export function tone(frequency:number,seconds=3,sampleRate=24000,amplitude=.55){return [Float32Array.from({length:Math.round(seconds*sampleRate)},(_,i)=>Math.sin(2*Math.PI*frequency*i/sampleRate)*amplitude)];}
export function energyStep(sampleRate=24000,seconds=8){return [Float32Array.from({length:sampleRate*seconds},(_,i)=>Math.sin(2*Math.PI*600*i/sampleRate)*(i/sampleRate<2?.03:i/sampleRate<6?.7:.03))];}
export function irregularTrack(sampleRate=24000){const data=new Float32Array(sampleRate*9);for(const time of [.25,.57,1.25,1.51,2.09,3.17,3.47,4.18,5.51,5.93,6.68,7.79,8.04]){const start=Math.round(sampleRate*time);for(let i=0;i<sampleRate*.06&&start+i<data.length;i++)data[start+i]=data[start+i]!+.65*Math.exp(-i/sampleRate*55)*Math.sin(2*Math.PI*500*i/sampleRate);}return [data];}
export function encodeWav(channels:readonly Float32Array[],rate:number):ArrayBuffer{
  const samples=channels[0]!.length,n=channels.length,bits=16,size=samples*n*2,buffer=new ArrayBuffer(44+size),dv=new DataView(buffer);
  const txt=(i:number,value:string)=>{for(let j=0;j<value.length;j++)dv.setUint8(i+j,value.charCodeAt(j));};
  txt(0,'RIFF');dv.setUint32(4,36+size,true);txt(8,'WAVE');txt(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,n,true);dv.setUint32(24,rate,true);dv.setUint32(28,rate*n*2,true);dv.setUint16(32,n*2,true);dv.setUint16(34,bits,true);txt(36,'data');dv.setUint32(40,size,true);
  for(let i=0;i<samples;i++)for(let c=0;c<n;c++){const x=Math.max(-1,Math.min(1,channels[c]![i]!));dv.setInt16(44+(i*n+c)*2,Math.round(x*(x<0?32768:32767)),true);}
  return buffer;
}
