#!/usr/bin/env python3
"""Independent deterministic test corpus — no production-module imports.

Run in an explicit disposable output directory. All PCM and images synthesized
locally; no sampled recordings, network, or third-party commercial artwork.
Ground truth is generated from mathematical formulas, not the app's analyzed
features. For rhythm estimation, accents are modest and beat onsets are known.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import math
from pathlib import Path
import wave
import numpy as np
from PIL import Image, ImageDraw

SAMPLE_RATE = 48000

def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def write_wav(path: Path, samples: np.ndarray) -> None:
    arr = np.asarray(samples, dtype=np.float64)
    if not np.isfinite(arr).all() or np.max(abs(arr), initial=0) > 1:
        raise ValueError("invalid generated PCM")
    raw = np.round(arr * 32767).astype("<i2").tobytes()
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1); f.setsampwidth(2)
        f.setframerate(SAMPLE_RATE)
        f.writeframes(raw)

def rhythm(bpm:int, duration:float=32, first:float=.65):
    n = int(duration*SAMPLE_RATE)
    y = np.zeros(n)
    # Low and mid-frequency transient on each regular beat. This is neither
    # a half/double oracle nor derived from an estimator; onset times are known.
    t = np.arange(round(.13*SAMPLE_RATE)) / SAMPLE_RATE
    attack = np.minimum(t/.003,1)
    env = attack * np.exp(-t/.028)
    pulse = env * (.70*np.sin(2*np.pi*(85*t+15*(1-np.exp(-t/.045))))+
                   .18*np.sin(2*np.pi*220*t)+.06*np.sin(2*np.pi*1120*t))
    beats=[]
    for i in range(10**5):
        beat = first + i * 60/bpm
        if beat+.13 > duration: break
        k = round(beat*SAMPLE_RATE)
        y[k:k+len(pulse)] += pulse*(.88 if i%4==0 else .73)
        beats.append(k/SAMPLE_RATE)
    return y, beats

def tones(freq: float, duration: float=4, gain: float=.3):
    t=np.arange(round(duration*SAMPLE_RATE))/SAMPLE_RATE
    fade=np.minimum(np.minimum(t/.025,(duration-t)/.025),1)
    return gain * np.sin(2*np.pi*freq*t) * fade.clip(0,1)

def wave_record(path:Path,y:np.ndarray,extra:dict):
    write_wav(path,y)
    # Basic physical PCM check, independent of app analyzer.
    with wave.open(str(path),"rb") as w:
        assert w.getnframes() == len(y) and w.getframerate() == SAMPLE_RATE
    return {"file":path.name,"sha256":sha(path),"sampleRate":SAMPLE_RATE,
            "durationSec":len(y)/SAMPLE_RATE,"channels":1,"sampleCount":len(y),
            "expectedRms":float(np.sqrt(np.mean(y*y))),**extra}

def image_fixture(output:Path):
    # Objective corners / geometry test: content must not be silently cropped,
    # vertically flipped, stretched, alpha-flattened, or mislabeled.
    w,h=640,360
    im=Image.new("RGBA",(w,h),(27,32,44,255))
    d=ImageDraw.Draw(im)
    for xy,color,txt in [((0,0,79,79),(240,60,50,255),"TL"),((560,0,639,79),(30,210,80,255),"TR"),
                         ((0,280,79,359),(35,95,230,255),"BL"),((560,280,639,359),(255,215,0,255),"BR")]:
        d.rectangle(xy,fill=color)
        d.text((xy[0]+20,xy[1]+20),txt,fill=(0,0,0,255))
    d.ellipse((250,110,389,249),fill=(200,60,150,180),outline=(240,240,240,255),width=2)
    d.rectangle((300,160,339,199),fill=(0,0,0,0))
    d.line((320,85,320,110),fill=(255,255,255,255),width=2)
    d.line((320,250,320,275),fill=(255,255,255,255),width=2)
    path=output/"orientation-alpha.png"
    im.save(path)
    return {"file":path.name,"sha256":sha(path),"width":w,"height":h,"mode":"RGBA",
            "pixelSamples":[{"xy":list(p),"rgba":list(im.getpixel(p))} for p in
                           [(4,4),(635,4),(4,355),(635,355),(320,180),(231,120),(255,180)]],
            "notes":"Four distinct corner blocks; circle non-square scaling visible; alpha=0 center."}

def create(output:Path)->dict:
    output.mkdir(parents=True,exist_ok=True)
    manifest={"schema":"musecanvas.qa-fixtures/v1","createdBy":"Independent QA",
              "publicUse":"QA-authored procedural synthesis; no external music or images.",
              "audio":[],"images":[]}
    for b in (60,90,120,150):
        y,beats=rhythm(b)
        manifest["audio"].append(wave_record(output/f"rhythm-{b}bpm.wav",y,
          {"fixture":"regular-beats","expectedBpm":b,"bpmRelativeErrorMax":.03,"onsetsSec":beats,
           "onsetCount":len(beats),"firstOnsetSec":beats[0],"notes":"Accent every fourth beat; ambiguity not treated as pass without explanation."}))
    y=np.zeros(4*SAMPLE_RATE)
    manifest["audio"].append(wave_record(output/"silence.wav",y,
        {"fixture":"silence","expectedBpm":None,"onsetsSec":[],"expectedBands":"all-zero or documented numerical noise",
         "notes":"Must not fabricate confident beat/BPM, normalized intensity or animation pulse."}))
    for freq,band in [(65,"low"),(800,"mid"),(6000,"high")]:
        manifest["audio"].append(wave_record(output/f"tone-{band}-{freq}hz.wav",tones(freq,5),
            {"fixture":"band-tone","expectedPeakHz":freq,"dominantBand":band,"notes":"Evaluate steady interior [0.2,4.8] s."}))
    step=np.concatenate([tones(120,2,.05),tones(120,2,.5),tones(120,2,.05),np.zeros(SAMPLE_RATE)])
    manifest["audio"].append(wave_record(output/"energy-step.wav",step,
        {"fixture":"energy-step","segments":[{"startSec":0,"endSec":2,"peak":.05},{"startSec":2,"endSec":4,"peak":.5},
        {"startSec":4,"endSec":6,"peak":.05},{"startSec":6,"endSec":7,"peak":0}],
        "expectedEnergyOrdering":"[2,4) > [0,2) ~= [4,6) > [6,7)","notes":"Measure away from short 25ms fades; render luminance should not jump with input gain."}))
    # Sparse test pulses: non-periodic timestamps prevent accepting random phase
    # or a merely periodic metronome as synchronized audio-reactive response.
    n=12*SAMPLE_RATE
    y=np.zeros(n)
    ons=[.7,1.8,3.2,4.95,7.18,8.1,10.65]
    pt=np.arange(round(.035*SAMPLE_RATE))/SAMPLE_RATE
    signal=.7*np.sin(2*np.pi*130*pt)*np.minimum(pt/.001,1)*np.exp(-pt/.007)
    for onset in ons:
        k=round(onset*SAMPLE_RATE); y[k:k+len(signal)]=signal
    manifest["audio"].append(wave_record(output/"sync-pulses.wav",y,
        {"fixture":"aperiodic-sync","onsetsSec":ons,"targetAvSyncAbsMs":80,
         "notes":"Compare independent PCM/output onset to visible diagnostic response in decoded capture with common timebase."}))
    manifest["images"].append(image_fixture(output))
    p=output/"corrupt-audio.wav"; p.write_bytes(b"RIFF\x00\x00\x00\x00WAVEbad")
    manifest["invalid"]=[{"file":p.name,"sha256":sha(p),"reason":"invalid truncated RIFF"}]
    p=output/"fake-image.png"; p.write_bytes(b"plain text, not PNG")
    manifest["invalid"].append({"file":p.name,"sha256":sha(p),"reason":"extension mismatch, invalid bytes"})
    (output/"oracle.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n")
    return manifest

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    m=create(args.output)
    print(json.dumps({"result":"generated","fixtureAudio":len(m["audio"]),"fixtureImages":len(m["images"]),
                      "invalid":len(m["invalid"]),"oracle":str(args.output/"oracle.json")},ensure_ascii=False))
