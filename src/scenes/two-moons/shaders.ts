export const quadV=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`
export const discV=`varying vec2 vUV;void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
export const skyF=`
varying vec2 vUV;uniform sampler2D uSky;uniform vec2 uFit,uCenter;uniform vec3 uSkyColor,uDefaultColor;
uniform float uTime,uMotion,uGlow,uDrift,uEnergy,uFlowBoost,uVisibleFlow,uHighAccent;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}
// Spatially averaged source color isolates diffuse galactic structure;
// cap rare bright star texels so the sharp star field stays in place.
vec3 galaxyTap(vec2 uv){return min(texture2D(uSky,clamp(uv,vec2(0.),vec2(1.))).rgb,vec3(.17,.16,.21));}
vec3 diffuseGalaxy(vec2 uv){
 vec2 r=vec2(.0018,.0032);vec3 c=galaxyTap(uv)*.24;
 c+=.12*(galaxyTap(uv+vec2(r.x,0.))+galaxyTap(uv-vec2(r.x,0.))+galaxyTap(uv+vec2(0.,r.y))+galaxyTap(uv-vec2(0.,r.y)));
 c+=.07*(galaxyTap(uv+r)+galaxyTap(uv-r)+galaxyTap(uv+vec2(r.x,-r.y))+galaxyTap(uv+vec2(-r.x,r.y)));
 return c;
}
void main(){
 vec2 uv=(vUV-.5)*uFit+uCenter;
 vec3 c=texture2D(uSky,uv).rgb;
 vec3 tint=clamp(uSkyColor/max(uDefaultColor,vec3(.008)),vec3(.3),vec3(2.7));
 c*=mix(vec3(1.),tint,.42);
 // Move only fine local haze on the diagonal galaxy band. Real underlying
 // photographed-style stars stay spatially fixed, no whole-screen UV warp.
 float center=.90-.74*uv.x;
 float band=exp(-pow((uv.y-center)/.127,2.));
 float core=exp(-pow((uv.x-.62)/.46,2.));
 float t=uTime*.032*uDrift;
 vec2 q=vec2(uv.x*17.+t*.85,uv.y*38.-t);
 float n=.68*noise(q)+.32*noise(q*2.3+vec2(-t*.28,t*.24));
 float pattern=(n-.38)*band*core;
 float gray=dot(c,vec3(.2126,.7152,.0722));
 // Small localized diffuse variations, native color retained on bright points.
 float halo=(.008+.007*uGlow+.002*uEnergy)*pattern*(1.-smoothstep(.08,.36,gray));
 c+=vec3(.29,.24,.42)*halo;
 c*=1.+band*(.055*uGlow+.027*uDrift*uMotion*(n-.5)+.016*uEnergy);
 // V1.1: a readable ribbon of low-frequency galactic matter travels in
 // both tangent and normal directions, at different slow phases. The
 // full-resolution star plate is not warped, nor is the ground/camera.
 // Preserve the optional upper author control as an additional gain.
 if(uVisibleFlow>.00001&&band>.025){
  float phase=uTime*.49;
  vec2 tangent=normalize(vec2(1.,-.74)),normal=vec2(-tangent.y,tangent.x);
  vec2 flow=tangent*(.075*sin(phase+uv.x*1.4+1.3)+.018*sin(phase*.70+uv.y*4.2))
           +normal*(.035*cos(phase*.73+uv.x*4.4+1.1));
  vec3 resting=diffuseGalaxy(uv);
  vec3 advected=diffuseGalaxy(uv+flow*uVisibleFlow);
  // Transfer the source's diffuse matter itself rather than merely adding
  // a nearly invisible difference. Preserve the positive high-frequency
  // residual at its original UV, keep bright stars independent, and bound
  // the recovered color so no black holes or chromatic clipping appear.
  vec3 skyTint=mix(vec3(1.),tint,.42);
  float diffuseMask=band*(.78+.22*core)*(1.-smoothstep(.10,.32,gray));
  vec3 transported=max(c-.8*resting*skyTint,vec3(0.))+.8*advected*skyTint;
  transported=clamp(transported,.40*c,2.70*c+vec3(.01));
  float transfer=clamp(diffuseMask*(1.28+.32*uFlowBoost)*smoothstep(0.,.20,uVisibleFlow),0.,1.);
  c=mix(c,transported,transfer);
  // A spatially phased (not whole-screen) soft density wave follows the
  // diffuse source tint. It is intrinsic motion, not an invented beat.
  float billow=.65*sin(phase+uv.x*18.+uv.y*6.)+.35*sin(phase*.53-uv.x*10.+uv.y*24.+1.6);
  c+=advected*mix(vec3(1.),tint,.42)*(.18*uVisibleFlow*billow)*diffuseMask;
 }
 // Dominant measured high-band energy at upper authored response only
 // illuminates actual textured galactic highlights, never whole-screen.
 if(uHighAccent>.00001){
  float detail=.48+.52*smoothstep(.015,.10,gray);
  c*=1.+uHighAccent*band*core*detail*vec3(.88,.95,1.);
 }
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
}`
export const groundF=`
varying vec2 vUV;uniform sampler2D uGround;
uniform float uGroundFitX,uGroundCenterX,uGroundScale,uLight,uTime,uMotion,uEnergy,uReflectionBoost,uReflectionPhase,uVisibleReflection;
void main(){
 vec2 uv=vec2((vUV.x-.5)*uGroundFitX+uGroundCenterX,vUV.y/uGroundScale);
 if(uv.y>.238||uv.y<0.)discard;
 vec4 p=texture2D(uGround,uv);
 if(p.a<.012)discard;
 // The foreground is anchored: no whole-frame or free-floating figure motion.
 // Reflect very low-amplitude diffuse moonlight on the exposed salt flat.
 float saltMask=exp(-pow((uv.y-.073)/.038,2.))*smoothstep(.08,.58,uv.x);
 float lum=dot(p.rgb,vec3(.2126,.7152,.0722));
 float highlights=smoothstep(.025,.18,lum);
 float glint=(.035+.13*uLight+.014*uEnergy)*saltMask*highlights*(.95+.05*uMotion*(uLight>0.?1.:0.)*sin(uv.x*7.+uTime*.06));
 vec3 c=p.rgb*vec3(1.+glint,1.+glint*.97,1.+glint*.90);
 // Upper authored terrain glow only: slow, broad reflected light travels
 // over the existing salt-flat highlights, not the terrain UV or observer.
 // The original/default pass is unchanged; no additional audio coupling.
 if(uReflectionBoost>.00001){
  float wetBand=exp(-pow((uv.y-.074)/.042,2.))*smoothstep(.29,.49,uv.x)*(1.-smoothstep(.985,1.,uv.x));
  float mineral=smoothstep(.018,.125,lum);
  float reflectedWave=.65*sin(uv.x*11.+uv.y*32.-uReflectionPhase)+.35*sin(uv.x*21.-uv.y*15.+uReflectionPhase*.62);
  float reflection=.08*(1.+reflectedWave)*wetBand*mineral*uReflectionBoost;
  c+=min(p.rgb*vec3(.94,.98,1.)*reflection,vec3(.018));
 }
 // V1.1 normal slow reflection rolls across only the wet salt streaks.
 // The broad hills, fixed foreground figure and every terrain UV stay
 // immobile, giving the lunar motion a stable visual reference.
 if(uVisibleReflection>.00001){
  float wet=exp(-pow((uv.y-.073)/.034,2.))*smoothstep(.34,.54,uv.x)*(1.-smoothstep(.985,1.,uv.x));
  float phase=uTime*.42;
  float sweep=.58*sin(uv.x*18.+uv.y*38.-phase)+.42*sin(uv.x*31.-uv.y*13.+phase*.65);
  float reflection=.17*(.58+.42*sweep)*wet*smoothstep(.018,.13,lum)*uVisibleReflection;
  c+=min(p.rgb*vec3(.90,.97,1.)*reflection,vec3(.016));
 }
 float alpha=p.a*smoothstep(.035,.24,p.a);
 gl_FragColor=vec4(c,alpha);
}`
export const moonF=`
varying vec2 vUV;uniform sampler2D uDisc;
uniform vec2 uTextureCenter;uniform float uTextureRadius;
uniform vec3 uLightDir,uTint;uniform float uYaw,uPitch,uRoll,uBrightness,uEnergy,uFar,uLunarAccent,uBeatAccent;
mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
void main(){
 vec2 disk=vUV*2.-1.;float r=length(disk);
 float edge=max(.001,fwidth(r));
 float alpha=1.-smoothstep(1.-edge,1.+edge,r);
 if(alpha<.001)discard;
 // Exact projected normal on a sphere, not a brightness/opacity trick on
 // full composition. Both discs are separately and opaquely occluding stars.
 vec3 n=normalize(vec3(disk,sqrt(max(0.,1.-dot(disk,disk)))));
 vec3 q=rz(uRoll)*rx(uPitch)*ry(uYaw)*n;
 vec2 p=q.xy;
 p*=min(1.,.994/max(length(p),.0001));
 vec2 tex=uTextureCenter+p*uTextureRadius;
 vec4 raw=texture2D(uDisc,tex);
 // Our original image is a real front-side crater plate, not a full globe
 // albedo: moderate libration remains in nearby projected texels.
 float phase=dot(n,normalize(uLightDir));
 // Tiny local relief modulation near the terminator follows the real
 // captured crater/albedo pattern. This is not a displaced 3D terrain map.
 float albedoLum=dot(raw.rgb,vec3(.2126,.7152,.0722));
 float litPhase=phase+(albedoLum-.24)*.045;
 float direct=max(litPhase,0.);
 float terminator=smoothstep(-.052,.078,litPhase);
 // Matte silvery regolith, a soft grazing-angle term rather than a
 // hard two-color sphere; physically inspired single-light shading.
 float scatter=mix(direct/(direct+.37+max(.02,n.z)*.18),sqrt(direct),.15)*terminator;
 float day=scatter*(1.35+.86*uBrightness);
 float night=.009+.012*uBrightness;
 vec3 c=raw.rgb*uTint*day + raw.rgb*vec3(.56,.72,1.)*night*(1.-terminator);
 c*=1.+uEnergy*.038*terminator;
 // Real weak low-frequency energy receives a gentle local tone response
 // only at strong authored settings. Existing lunar shading stays intact.
 if(uLunarAccent>.00001)c*=1.+uLunarAccent*(.65+.35*smoothstep(.12,.82,direct))*terminator;
 // Actual analyzer beat/onset pulse, with audible carrier, confined to
 // a softly lit narrow lunar rim. Not a generated rhythmic flash.
 if(uBeatAccent>.00001){
  float litRim=smoothstep(.55,.94,r)*terminator*smoothstep(.15,.80,direct);
  c*=1.+uBeatAccent*litRim;
 }
 // Dark hemisphere occludes the underlying stars, but blue-black
 // reflected ambient illumination makes the silhouette feel atmospheric.
 c+=vec3(.0032,.0051,.0105)*(1.-terminator)*(.66+.34*n.z);
 c*=1.-uFar*.045;
 gl_FragColor=vec4(c,alpha);
}`
export const haloF=`
varying vec2 vUV;uniform float uStrength;
void main(){
 vec2 p=vUV*2.-1.;float r=length(p);
 // Restrained pale moon scintillation confined to narrow edge halo. The
 // lunar disc subsequently occludes the internal portion completely.
 float ring=exp(-pow((r-.705)/.085,2.));
 float brightSide=smoothstep(-.24,.38,p.x+.1*p.y);
 float a=ring*(.012+.022*uStrength)*brightSide;
 gl_FragColor=vec4(.57,.64,.79,a);
}`
export const starV=`
attribute vec4 aStar;attribute vec3 aColor;attribute float aSparkle;
varying vec3 vColor;varying float vAlpha,vSparkle;
uniform float uTime,uMotion,uTwinkle,uTwinkleBoost,uEnergy,uHeight,uHighAccent;
void main(){
 float phase=aStar.x+uTime*aStar.y;
 float flicker=sin(phase)*.63+sin(phase*.61+aStar.x*1.7)*.37;
 float varyingBrightness=1.+uMotion*uTwinkle*flicker*.24;
 // Explicit upper-end twinkle emphasis only for brighter true star points.
 // Retain the same independent slow phases/rates and exact default pixels.
 if(uTwinkleBoost>.00001){
  float selected=smoothstep(.30,.60,aStar.w);
  varyingBrightness=clamp(varyingBrightness+uTwinkleBoost*.22*selected*flicker,.58,1.42);
 }
 vAlpha=aStar.w*varyingBrightness*(1.+uEnergy*.075);
 // High measured band highlights existing real points, not a new
 // particle system or higher-frequency twinkle oscillator.
 if(uHighAccent>.00001)vAlpha*=1.+1.25*uHighAccent*smoothstep(.27,.60,aStar.w);
 vColor=aColor;vSparkle=aSparkle;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 gl_PointSize=clamp(aStar.z*uHeight,1.4,12.);
}`
export const starF=`
varying vec3 vColor;varying float vAlpha,vSparkle;
void main(){
 vec2 p=gl_PointCoord-.5;float d=dot(p,p);
 float core=exp(-d*85.);
 float halo=exp(-d*16.)*.32;
 float rays=(exp(-abs(p.x)*28.-abs(p.y)*5.)+exp(-abs(p.y)*28.-abs(p.x)*5.))*.20*vSparkle;
 float fade=1.-smoothstep(.18,.25,d);
 gl_FragColor=vec4(vColor,(core+halo+rays)*vAlpha*fade);
}`
