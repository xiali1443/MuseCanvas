import {STARRY_V11_MOTION as tuning} from './motion'

// GLSL requires floating point literals to stay floats even when the TS
// constant is an integer; the same constants drive the CPU bound audit.
const g=(n:number)=>Number.isInteger(n)?`${n}.0`:String(n)

export const quadVertex=`
varying vec2 vUV;
void main(){vUV=uv;gl_Position=vec4(position.xy,0.0,1.0);}
`

/** The paint source and two authored data maps have independent semantic
 * channels. Color textures enter linear working RGB via THREE's SRGB texture
 * formats. Data maps are NoColorSpace, not color images. Output is linear,
 * for the parent's compositing/color conversion, NOT final display gamma. */
export const starryFragment=`
varying vec2 vUV;
uniform sampler2D uPaint,uMotionMap,uLightMap;
uniform vec2 uSize;
uniform vec4 uSkyRect,uGroundRect;
uniform float uLayered,uMotion,uTime,uSeed,uSkyFlow,uSpeed,uStarBreath,uWater;
uniform float uLow,uMid,uHigh,uAccent;
const float TAU=6.28318530718;

vec2 gluv(vec2 xy){return vec2(xy.x,1.0-xy.y);}
vec3 original(vec2 q){
  return texture2D(uPaint,gluv(clamp(q,vec2(0.0),vec2(1.0)))).rgb;
}
vec3 motionField(vec2 q){return texture2D(uMotionMap,gluv(clamp(q,vec2(0.0),vec2(1.0)))).rgb;}
vec3 lightField(vec2 q){return texture2D(uLightMap,gluv(clamp(q,vec2(0.0),vec2(1.0)))).rgb;}
vec2 uvInRect(vec2 q,vec4 rect){return (rect.xy+q*rect.zw)/uSize;}

vec3 paintAt(vec2 q){
  vec3 base=original(q);
  if(uMotion<0.5)return base; // exact still, no audio reaction
  vec3 field=motionField(q);
  float region=field.b*255.0-127.0;
  float sky=clamp(region/128.0,0.0,1.0);
  float water=clamp(-region/127.0,0.0,1.0);
  if(sky>0.001){
    // Local tangent from the ORIGINAL paint tensor and authored star vortices.
    // The previous symmetric dual-phase crossfade cancelled the first-order
    // displacement of a straight brush stroke. A single continuous transport
    // field now carries each pigment along its local arc; phase travels across
    // the sky, and a much smaller cross-stream wave creates independent swirls.
    // No camera transform, whole-frame displacement or hard phase reset.
    vec2 dir=field.rg*2.0-1.0;
    dir/=max(1.0,length(dir));
    vec2 h=lightField(q).rg;
    if(uSkyFlow>0.001){
      float t=uTime*uSpeed*${g(tuning.skyAngularRate)};
      float phase=t-q.x*8.4-q.y*4.5+0.65*sin(q.y*8.0+q.x*2.4)+uSeed*TAU;
      float stream=0.74*sin(phase)+0.26*sin(phase*1.57+q.y*8.1-0.8);
      float crossStream=${g(tuning.skyCrossFraction)}*cos(phase*0.78+q.x*5.1);
      // The map already protects stellar centres; retain a second core pin
      // so the bright nuclei stay recognizable while their strokes circulate.
      float corePin=1.0-0.88*smoothstep(0.72,0.96,h.r);
      float strength=pow(uSkyFlow,${g(tuning.responsePower)});
      float distance=sky*strength*(${g(tuning.skyBasePixels)}+${g(tuning.skyLowPixels)}*uLow+${g(tuning.skyMidPixels)}*uMid);
      vec2 offset=(dir*stream+vec2(-dir.y,dir.x)*crossStream)*distance*corePin;
      // Full-strength offset < 35 original pixels, within the protected
      // inward feather (12..41px). Keep the source impasto sharp rather
      // than averaging opposed displacements, which hid the former motion.
      vec3 advected=original(q+offset/uSize);
      base=mix(base,advected,sky*0.98);
      float ribbon=sin(phase+0.9);
      float flowingLight=strength*sky*(0.058*ribbon*(0.75+0.25*uMid)+
                          0.026*uLow*(0.5+0.5*sin(phase*0.82-0.6)));
      base*=1.0+flowingLight;
    }
    if(uStarBreath>0.001){
      // Every highlighted ring follows the original individually authored
      // stellar geometry. No new discs/white blobs; colour follows pigment.
      float th=h.g*TAU;
      float wave=sin(uTime*0.68-th*1.8+uSeed*TAU);
      float smaller=sin(uTime*1.07+th*2.5+uSeed*3.0);
      float warm=smoothstep(0.015,0.30,base.r-base.b);
      float breath=uStarBreath*h.r*(0.145*wave+0.035*smaller+
                    0.12*uHigh+0.045*uMid+0.045*uAccent);
      base*=1.0+breath*(0.51+0.49*warm);
      base+=vec3(0.016,0.008,0.000)*max(breath,0.0)*warm;
    }
  }else if(water>0.001 && uWater>0.001){
    // Independent perspective waves: dense at the horizon, broad in the
    // nearer reflections. Painted boats/shore/land are never displaced.
    // A motion phase this different from the sky establishes spatial depth.
    float t=uTime*${g(tuning.waterAngularRate)}+uSeed*TAU;
    float depth=clamp((q.y-0.66)/0.34,0.0,1.0);
    float ripple=27.0*log(1.0+3.8*depth)+q.x*7.0-t;
    float waveX=0.72*sin(ripple)+0.28*sin(ripple*0.61-q.x*11.0+t*0.72);
    float waveY=${g(tuning.waterCrossFraction)}*sin(ripple*0.76-t*0.48);
    float strength=pow(uWater,${g(tuning.responsePower)});
    float drift=water*strength*(0.58+0.42*depth)*(${g(tuning.waterBasePixels)}+${g(tuning.waterLowPixels)}*uLow+${g(tuning.waterMidPixels)}*uMid);
    vec3 moved=original(q+vec2(waveX,waveY)*drift/uSize);
    base=mix(base,moved,water*0.98);
    // Actual painted gold reflection strokes supply the highlight mask;
    // blue strokes move with the wave, gold highlights travel in a distinct
    // direction. Both are bounded locally, never a full frame flash.
    float gold=smoothstep(0.018,0.36,base.r-base.b);
    float blue=smoothstep(0.015,0.28,base.b-base.r);
    float glitter=sin(ripple*1.32-q.x*18.0+t*0.46);
    float shine=strength*water*(gold*(0.125*glitter+0.075*uHigh+0.035*uAccent)
                  +blue*(0.035*sin(ripple+1.7)+0.026*uLow));
    base*=1.0+shine;
  }
  return clamp(base,vec3(0.0),vec3(1.0));
}

void main(){
  vec2 q=vec2(vUV.x,1.0-vUV.y);
  vec2 skyQ=uvInRect(q,uSkyRect);
  vec3 c;
  if(uLayered<0.5){
    c=paintAt(skyQ);
  }else{
    vec2 groundQ=uvInRect(q,uGroundRect);
    float matte=lightField(groundQ).b;
    // The two domains are from distinct original painted regions, both
    // uniformly scaled, joined at the hand-traced original mountain ridge.
    // Only within this tiny brush-edge transition are both sampled.
    if(matte<0.002)c=paintAt(skyQ);
    else if(matte>0.998)c=paintAt(groundQ);
    else c=mix(paintAt(skyQ),paintAt(groundQ),matte);
  }
  gl_FragColor=vec4(c,1.0);
}
`
