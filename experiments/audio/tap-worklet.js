/** Diagnostic-only real audio graph tap: passes PCM through, emits actual threshold timestamps. */
class MuseAudioTap extends AudioWorkletProcessor {
  lastOnset=-Infinity;
  process(inputs,outputs){
    const input=inputs[0]||[],output=outputs[0]||[];
    const count=output[0]?.length||128;
    for(let c=0;c<output.length;c++){
      const src=input[c]||input[0];if(src)output[c].set(src);else output[c].fill(0);
    }
    for(let n=0;n<count;n++){
      let peak=0;for(const channel of input)peak=Math.max(peak,Math.abs(channel[n]||0));
      const now=(currentFrame+n)/sampleRate;
      if(peak>.12&&now-this.lastOnset>.19){this.lastOnset=now;this.port.postMessage({contextTime:now,peak});}
    }
    return true;
  }
}
registerProcessor('muse-audio-tap',MuseAudioTap);
