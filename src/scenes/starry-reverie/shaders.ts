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
    // Local tangent from the ORIGINAL paint stroke structure tensor and
    // authored swirl. Two phase-offset sample paths crossfade when wrapping,
    // preserving continuous directional flow rather than wobbling the image.
    vec2 dir=field.rg*2.0-1.0;
    if(uSkyFlow>0.001){
      float phase=uTime*uSpeed*0.140 + uSeed + q.x*1.46+q.y*0.92+
                  0.14*sin(q.x*13.0-q.y*8.0);
      float p0=fract(phase),p1=fract(phase+0.5);
      // Max displacement <= 14 original-art pixels at the full-strength
      // interior. The strength vanishes within 12px of static land/trees
      // and reaches full only after 41px of clearance.
      float distance=uSkyFlow*sky*(19.0+5.0*uLow+2.5*uMid);
      vec2 stretch=dir*distance/uSize;
      vec3 paint0=original(q+stretch*(p0-0.5));
      vec3 paint1=original(q+stretch*(p1-0.5));
      float w0=1.0-abs(p0*2.0-1.0);
      vec3 advected=mix(paint1,paint0,w0);
      // A subtle still fraction retains the impasto ridges during crossfade.
      base=mix(base,advected,sky*0.88);
      float ribbon=sin(uTime*uSpeed*0.47-q.x*16.0-q.y*11.5+uSeed*TAU);
      float quietFlow=0.032*uSkyFlow*sky*ribbon*(0.72+0.28*uMid);
      base*=1.0+quietFlow;
    }
    if(uStarBreath>0.001){
      // Every highlighted ring follows the original individually authored
      // stellar geometry. No new discs/white blobs; colour follows pigment.
      vec2 h=lightField(q).rg;
      float th=h.g*TAU;
      float wave=sin(uTime*0.82-th*1.8+uSeed*TAU);
      float smaller=0.5+0.5*sin(uTime*1.19+th*2.5+uSeed*3.0);
      float warm=smoothstep(0.015,0.30,base.r-base.b);
      float breath=uStarBreath*h.r*(0.066*wave+0.026*smaller+
                    0.10*uHigh+0.044*uMid+0.07*uAccent);
      base*=1.0+breath*(0.51+0.49*warm);
      base+=vec3(0.010,0.005,0.000)*max(breath,0.0)*warm;
    }
  }else if(water>0.001 && uWater>0.001){
    // A separate region-restricted wave; the village, boats and land stay
    // byte-identical in a normal-motion render at every timestamp.
    float t=uTime*0.63+uSeed*TAU;
    float ripple=q.y*61.0+q.x*8.5-t;
    float waveX=sin(ripple)*0.69+sin(q.y*109.0-q.x*15.0+t*0.71)*0.31;
    float waveY=sin(ripple*0.76-t*0.48)*0.23;
    float drift=water*uWater*(5.3+2.6*uLow+1.0*uMid);
    vec3 moved=original(q+vec2(waveX,waveY)*drift/uSize);
    base=mix(base,moved,water*0.92);
    // Actual painted gold reflection strokes supply the highlight mask;
    // a moving glint is bounded and local, never a full frame flash.
    float gold=smoothstep(0.018,0.36,base.r-base.b);
    float glitter=sin(q.y*117.0-q.x*22.0-t*1.32);
    float shine=uWater*water*gold*(0.042*glitter+0.055*uHigh+0.025*uAccent);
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
