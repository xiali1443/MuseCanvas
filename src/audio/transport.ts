/** Absolute-time transport for decoded music. The Web Audio graph's sample clock
 *  determines playback and loops; RAF is only for rendering, never time integration. */
export type LoopRegion=Readonly<{enabled:boolean;start:number;end:number}>;
export type PlaybackState='paused'|'playing'|'ended'|'disposed';
const unit=(n:number)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):0;
const bounded=(n:number,duration:number)=>Number.isFinite(n)?Math.min(duration,Math.max(0,n)):0;
export function positionForElapsed(offset:number,elapsed:number,duration:number,loop:LoopRegion):number{
  const linear=bounded(offset,duration)+Math.max(0,Number.isFinite(elapsed)?elapsed:0);
  if(loop.enabled&&loop.end>loop.start){const len=loop.end-loop.start;return loop.start+((linear-loop.start)%len+len)%len;}
  return bounded(linear,duration);
}
export class AudioTransport {
  private stateValue:PlaybackState='paused';
  private position=0;private anchorTime=0;private anchorOffset=0;
  private source:AudioBufferSourceNode|null=null;private sourceGain:GainNode|null=null;
  private readonly master:GainNode;private volumeValue=1;private mutedValue=false;
  private intent=0;
  private loop:LoopRegion;
  constructor(private readonly context:AudioContext,readonly buffer:AudioBuffer, destination:AudioNode=context.destination){
    if(buffer.duration<=0||!Number.isFinite(buffer.duration))throw new RangeError('Invalid audio duration');
    this.loop={enabled:false,start:0,end:buffer.duration};
    this.master=context.createGain();this.master.connect(destination);
  }
  get duration():number{return this.buffer.duration;}
  get state():PlaybackState{return this.stateValue;}
  get currentTime():number{return this.timeAtContextTime(this.context.currentTime);}
  /** For software clock verification and visual timing, valid for the current playback anchor. */
  timeAtContextTime(contextTime:number):number{return this.stateValue==='playing'?positionForElapsed(this.anchorOffset,contextTime-this.anchorTime,this.duration,this.loop):this.position;}
  /** Use estimated audible-output context time when the platform reports it; this
   *  does not prove physical speaker/display latency on arbitrary hardware. */
  get visualTime():number{
    if(this.stateValue!=='playing')return this.currentTime;
    const logical=this.context.currentTime;let audible=logical;
    try{
      const stamp=this.context.getOutputTimestamp?.();
      if(stamp&&typeof stamp.contextTime==='number'&&typeof stamp.performanceTime==='number'&&stamp.contextTime>0&&stamp.contextTime<=logical+0.05&&logical-stamp.contextTime<0.50){
        const now=performance.now();
        const predicted=stamp.contextTime+Math.max(0,now-stamp.performanceTime)/1000;
        if(Number.isFinite(predicted))audible=Math.min(logical,Math.max(stamp.contextTime,predicted));
      }
    }catch{/* Optional timestamp is not implemented by all engines. */}
    return positionForElapsed(this.anchorOffset,Math.max(0,audible-this.anchorTime),this.duration,this.loop);
  }
  get loopRegion():LoopRegion{return {...this.loop};}
  get muted():boolean{return this.mutedValue;}
  get volume():number{return this.volumeValue;}
  private active(){if(this.stateValue==='disposed')throw new Error('Audio transport disposed');}
  private clearSource(tail=true){
    const node=this.source,gain=this.sourceGain;this.source=null;this.sourceGain=null;
    if(!node||!gain)return;
    node.onended=()=>{node.disconnect();gain.disconnect();};
    const now=this.context.currentTime;
    try{
      if(!tail){node.stop(now);node.onended=null;node.disconnect();gain.disconnect();return;}
      gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(0,now,0.002);
      node.stop(now+0.01);
    }catch{node.onended=null;node.disconnect();gain.disconnect();}
  }
  private createSource(offset:number){
    this.clearSource();
    const node=this.context.createBufferSource(),gain=this.context.createGain();
    node.buffer=this.buffer;node.loop=this.loop.enabled;
    if(this.loop.enabled){node.loopStart=this.loop.start;node.loopEnd=this.loop.end;}
    const now=this.context.currentTime;
    gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(1,now+0.008);
    node.connect(gain).connect(this.master);
    this.source=node;this.sourceGain=gain;this.anchorTime=now;this.anchorOffset=offset;this.position=offset;this.stateValue='playing';
    node.onended=()=>{
      node.disconnect();gain.disconnect();
      if(this.source!==node)return;
      this.source=null;this.sourceGain=null;this.position=this.duration;this.stateValue='ended';
    };
    try{node.start(now,offset);}catch(error){this.source=null;this.sourceGain=null;node.disconnect();gain.disconnect();this.stateValue='paused';throw error;}
  }
  private playbackOffset(time:number):number{
    if(this.loop.enabled&&(time<this.loop.start||time>=this.loop.end))return this.loop.start;
    return time>=this.duration?0:time;
  }
  async play():Promise<void>{
    this.active();if(this.stateValue==='playing')return;
    const token=++this.intent;
    await this.context.resume();
    if(token!==this.intent||this.stateValue==='disposed')return;
    if(this.context.state!=='running')throw new Error('请先通过用户交互允许浏览器播放音频。');
    this.createSource(this.playbackOffset(this.position));
  }
  pause():void{
    this.active();++this.intent;
    if(this.stateValue==='playing'){this.position=this.currentTime;this.clearSource();}
    this.stateValue='paused';
  }
  seek(time:number):void{
    this.active();const next=bounded(time,this.duration);
    if(this.stateValue==='playing'){
      if(!this.loop.enabled&&next>=this.duration){this.clearSource();this.position=this.duration;this.stateValue='ended';}
      else this.createSource(this.playbackOffset(next));
    }else{this.position=next;this.stateValue='paused';}
  }
  setLoop(region:LoopRegion):void{
    this.active();
    const a=region.start,b=region.end;
    if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b>this.duration||b-a<0.05)throw new RangeError('循环区间至少 50ms 且不得超出音频范围。');
    const wasPlaying=this.stateValue==='playing',at=this.currentTime;
    this.loop={enabled:region.enabled,start:a,end:b};
    if(wasPlaying)this.createSource(this.playbackOffset(at));
  }
  private updateGain(){const now=this.context.currentTime;this.master.gain.cancelScheduledValues(now);this.master.gain.setTargetAtTime(this.mutedValue?0:this.volumeValue,now,0.01);}
  setVolume(volume:number):void{this.active();this.volumeValue=unit(volume);this.updateGain();}
  setMuted(muted:boolean):void{this.active();this.mutedValue=Boolean(muted);this.updateGain();}
  dispose():void{if(this.stateValue==='disposed')return;++this.intent;this.position=this.currentTime;this.clearSource(false);this.master.disconnect();this.stateValue='disposed';}
}
