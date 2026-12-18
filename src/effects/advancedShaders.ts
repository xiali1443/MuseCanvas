/** Straight source RGBA; LayerCompositor's transparent scratch target applies
 * NormalBlending, producing a premultiplied linear RGB texture. No final sRGB
 * conversion in these materials. All math is bounded and antialiased. */
export const particleVertex = `
attribute vec2 aCenter, aRadii;
attribute float aAngle,aOpacity,aVariant,aDepth;
uniform float uAspect;
varying vec2 vP;
varying float vOpacity,vVariant,vDepth;
void main(){
 vec2 p=position.xy*aRadii;
 float c=cos(aAngle),s=sin(aAngle);
 vec2 world=aCenter+mat2(c,s,-s,c)*p;
 vP=uv*2.-1.;vOpacity=aOpacity;vVariant=aVariant;vDepth=aDepth;
 gl_Position=vec4(world*vec2(2./uAspect,2.),0.,1.);
}
`
const helpers=`
#define PI 3.141592653589793
float aa(float x){return max(.015,fwidth(x));}
float softShape(float dist){return 1.-smoothstep(-aa(dist),aa(dist),dist);}
float segDist(vec2 p,vec2 a,vec2 b){vec2 ba=b-a;float h=clamp(dot(p-a,ba)/max(1e-6,dot(ba,ba)),0.,1.);return length(p-a-ba*h);}
`
export const particleFragment = `
varying vec2 vP;
varying float vOpacity,vVariant,vDepth;
uniform vec3 uColor;
uniform int uEffect;
${helpers}
void main(){
 vec2 p=vP;float r=length(p),alpha=0.;vec3 color=uColor;
 if(uEffect==0){
  // Six folded ice arms with a shorter inner and outer branch. Distance field
  // retains clean natural silhouette at all rotations, with defocused far snow.
  float angle=abs(mod(atan(p.y,p.x)+PI/6.,PI/3.)-PI/6.);
  vec2 f=vec2(cos(angle),sin(angle))*r;
  float arm=segDist(f,vec2(.05,0.),vec2(.84,0.));
  float branchA=segDist(f,vec2(.36,0.),vec2(.60,.18));
  float branchB=segDist(f,vec2(.63,0.),vec2(.75,.12));
  float outline=min(arm,min(branchA,branchB));
  float crystal=softShape(outline-(.034+.015*vVariant));
  float nucleus=exp(-r*r*37.)*.85;
  float soft=exp(-r*r*5.8)*(1.-smoothstep(.75,1.0,r));
  float detailed=smoothstep(.20,.67,vDepth);
  alpha=mix(soft*.68, max(crystal,nucleus), detailed);
  color=mix(uColor,vec3(1.),.19+detailed*.18);
 }else if(uEffect==1){
  // Curved, slightly asymmetrical petal with soft rim light, basal color and
  // delicate central crease. Rotating width comes from actual independent roll.
  float h=clamp(p.y*.5+.5,0.,1.);
  float width=max(.02,pow(max(0.,sin(PI*h)),.56)*(.47+.40*h));
  float shape=max(abs(p.y)-.91,(abs(p.x-.14*sin(h*3.2))-width));
  float mask=softShape(shape+.010*sin(17.*p.y+1.6*p.x));
  float side=clamp(p.x*.50+.50,0.,1.);
  float lit=pow(h,.8);
  float fold=exp(-pow(abs(p.x+.08*sin(PI*h))/.17,2.))*sin(PI*h);
  float vein=.045*sin(p.x*24.+h*4.0)*sin(PI*h);
  color=uColor*(.66+.38*lit+.15*side-vein-.12*fold);
  color=mix(color,vec3(1.0,.84,.70),
   clamp(.16*lit+.12*pow(side,4.)+.14*(1.-vVariant),0.,.40));
  alpha=mask*(.74+.26*lit)*(.85+.15*vVariant);
 }else if(uEffect==2){
  // Out-of-focus light discs/camera-aperture polygon, soft edge, ring and
  // slight optics variation. No hard glitter stamps.
  float a=atan(p.y,p.x)+PI;
  float f=cos(floor(.5+a/(PI/3.))*(PI/3.)-a)*r/.866;
  float lens=mix(r,f,.25*vVariant);
  float disk=1.-smoothstep(.54,.97,lens);
  float rim=exp(-pow(abs(lens-.72)/(.12+.10*(1.-vDepth)),2.));
  float core=exp(-pow(lens/.56,2.));
  alpha=(disk*(.34+.22*core)+rim*.28)*(1.-smoothstep(.91,1.,r));
  color=mix(uColor,vec3(1.,.68,.36),.24*vVariant);
  color=mix(color,vec3(1.,.96,.84),.17*core);
 }else if(uEffect==3){
  // Star depth: bright tiny central core, a round diffraction lobe, plus four
  // delicate rays on a subset of near/bright stars (not equal cross stickers).
  float core=exp(-r*r*(13.+13.*vDepth));
  float halo=exp(-r*r*5.6);
  float ray=exp(-abs(p.x)*18.-abs(p.y)*2.8)+exp(-abs(p.y)*18.-abs(p.x)*2.8);
  float near=smoothstep(.61,.95,vDepth)*smoothstep(.41,.78,vVariant);
  alpha=(core*.89+halo*.21+ray*.25*near)*(1.-smoothstep(.75,1.,r));
  color=mix(uColor,vec3(1.,.97,.87),.16+.31*core);
 }else if(uEffect==4){
  // Light dust is not a second starfield: asymmetrical mote, subtle opacity,
  // no spiky diffraction, and progressively softer focus in the foreground.
  float oval=length(vec2(p.x*1.18,p.y*.85));
  float core=exp(-oval*oval*(8.+9.*(1.-vDepth)));
  float blur=exp(-oval*oval*3.7)*(1.-smoothstep(.72,1.,r))*.28;
  alpha=(core*.73+blur)*(1.-smoothstep(.8,1.,r));
  color=mix(uColor,vec3(1.,.93,.72),core*.15);
 }else if(uEffect==5){
  // Spectrum cells maintain their real per-bin amplitude. Rounded corners
  // are in local sprite coords; no time-animated synthesized content.
  vec2 q=abs(p)-vec2(.70,.82);
  float dist=length(max(q,0.))+min(max(q.x,q.y),0.)-.16;
  float shape=softShape(dist);
  float l=clamp(.5+.5*p.y,0.,1.);
  color=mix(uColor*.67,uColor+(vec3(1.)-uColor)*.28,l);
  color=mix(color,uColor*.77,.13*vVariant);
  alpha=shape*(.75+.25*l);
 }else{
  // A real tapered meteor trail from the left tail to the right hot head.
  // Exponential ionization glow with a fine bright core, head rounded.
  float s=clamp((p.x+1.)/1.75,0.,1.);
  float envelope=pow(s,.72)*(1.-smoothstep(.72,.99,p.x));
  float dy=abs(p.y);
  float width=.14+.60*s;
  float halo=exp(-pow(dy/(max(.04,width)),2.)*3.3);
  float spine=exp(-pow(dy/(max(.025,width*.17)),2.)*2.);
  float head=exp(-pow(abs(p.x-.72)/.095,2.)-p.y*p.y*11.);
  alpha=(envelope*(.47*halo+.62*spine)+.66*head)*(1.-smoothstep(.86,1.,dy));
  color=mix(uColor*.76,vec3(.95,.98,1.),clamp(.43*spine+.57*head,0.,1.));
 }
 gl_FragColor=vec4(clamp(color,0.,1.),clamp(alpha*vOpacity,0.,.98));
}
`

export const quadVertex=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`
const quadCommon=`
varying vec2 vUV;
uniform float uTime,uSeed,uAspect,uPixelHeight,uDensity,uSpeed,uSize,uAngle,uStrength,uAudio,uQuality;
uniform vec3 uColor;
#define PI 3.141592653589793
vec2 rotate2(vec2 p,float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c)*p;}
float hash21(vec2 p){
 // Polynomial hash avoids unstable giant sin arguments in tiny grain cells.
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
float vn(vec2 p){
 vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
 return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x),u.y);
}
float fbm(vec2 p){
 float v=vn(p)*.54;
 p=rotate2(p*2.02,.61)+13.6;v+=vn(p)*.27;
 p=rotate2(p*2.07,-.48)+4.3;v+=vn(p)*.135;
 if(uQuality>.6){p=rotate2(p*2.03,.77)+19.7;v+=vn(p)*.055;}
 return v;
}
`
export const grainFragment=`${quadCommon}
void main(){
 vec2 p=vUV*vec2(uAspect,1.)*uPixelHeight;
 float scale=max(.7,(1.15+1.20*(1.-uQuality))*uSize);
 // Actual frame phase follows authored wall-clock time (bounded changes at
 // 6–12Hz). Separate spatial samples for fine grain and organic clusters.
 float t=uTime*uSpeed;
 float tick=floor(t*7.);
 vec2 shift=vec2(cos(uAngle),sin(uAngle))*floor(t*1.3);
 vec2 cell=floor(p/scale+shift);
 vec2 key=cell+vec2(uSeed*.47+tick*.643,uSeed*.91-tick*.813);
 float g=hash21(key),g2=hash21(key+43.7);
 float centered=(g+g2-1.);
 float grainPatch=vn(cell*.16+vec2(uSeed*.027,tick*.047));
 float densityGate=smoothstep(1.-uDensity-.08,1.-uDensity+.04,hash21(key+139.5));
 float polarity=smoothstep(-.035,.035,centered);
 float alpha=pow(abs(centered),.78)*densityGate*uStrength*(.19+.09*grainPatch)*(1.+.10*uAudio);
 // Subtle matte luma noise; slight warmth is user-controlled. No fake
 // underlying-image sample (grain is a reusable transparent overlay).
 vec3 dark=uColor*.085, light=mix(uColor,vec3(1.),.20);
 gl_FragColor=vec4(mix(dark,light,polarity),clamp(alpha,0.,.40));
}
`
export const fogFragment=`${quadCommon}
void main(){
 vec2 p=(vUV-.5)*vec2(uAspect,1.),dir=vec2(cos(uAngle),sin(uAngle));
 float t=uTime*uSpeed;
 vec2 k=vec2(uSeed*.052,uSeed*.083);
 vec2 q=p/(max(.25,uSize))*vec2(2.2,4.1);
 float warp=fbm(q*.7+vec2(t*.029,-t*.020)+k+4.1);
 vec2 adv=q+vec2(0.,warp-.5)*1.7-dir*t*.071+k;
 float nearN=fbm(adv),farN=fbm(q*.65-dir*t*.031+k+11.);
 float mistNear=smoothstep(.53-uDensity*.22,.76-uDensity*.12,nearN);
 float mistFar=smoothstep(.50-uDensity*.14,.78-uDensity*.15,farN);
 // Wide ground haze, separately moving narrow wisps; fade up into the
 // distance. Two different advection speeds/scale fields prevent flat noise.
 float ground=pow(clamp(1.-vUV.y,0.,1.),1.45);
 float strip=exp(-pow(abs(vUV.y-.35-.09*(warp-.5))/.32,2.));
 float alpha=uStrength*uDensity*(mistNear*.52*strip+mistFar*.34*ground);
 alpha*=1.+.16*uAudio;
 float lit=.61+.39*farN;
 vec3 color=mix(uColor*.70,uColor,lit);
 gl_FragColor=vec4(color,clamp(alpha,0.,.48));
}
`
export const auroraFragment=`${quadCommon}
void main(){
 vec2 p=(vUV-.5)*vec2(uAspect,1.);
 p=rotate2(p,-uAngle);
 float t=uTime*uSpeed;
 float span=max(.65,uAspect);
 float x=p.x/span;
 float y=p.y;
 float seed=uSeed*.031;
 vec3 rgb=vec3(0.);float alpha=0.;
 for(int i=0;i<3;i++){
  float j=float(i);
  float layerGate= i==0?1.:i==1?smoothstep(.15,.68,uDensity):smoothstep(.55,.94,uDensity);
  if(i==2&&uQuality<.6)layerGate=0.;
  float q=x*(5.1+j*.55)/max(.35,sqrt(uSize));
  // The same winding magnetic sheet projects into separate depths. Related
  // bends keep a hierarchy rather than three disconnected crossing neon ropes.
  float crest=.10-j*.155+.095*sin(q*1.04+t*.19+j*.47+seed)
      +.052*sin(q*2.38-t*.095+j*.90+seed*.57)
      +.021*sin(q*4.15+t*.11+j*1.26+seed*.41);
  crest+=.024*(fbm(vec2(q*1.1+t*.045,j*2.13+seed))-.5)+.035*x;
  float h=y-crest;
  float sheet=fbm(vec2(q*1.62+t*.045,j*3.18+seed));
  // A real curtain profile: softly glowing lower boundary, broad feathered
  // vertical light, many fine varying-length magnetic filaments.
  float width=(.20+.112*sheet+.025*j)*sqrt(uSize);
  float folds=.5+.5*sin(q*24.0+5.2*fbm(vec2(q*5.1+t*.10,j+seed)));
  float thin=.5+.5*sin(q*66.3+3.3*vn(vec2(q*11.1+t*.08,j*1.9+seed)));
  float height=width*(.69+.40*folds+.17*thin);
  float up=smoothstep(-.047*sqrt(uSize),.019*sqrt(uSize),h)
      *exp(-max(0.,h)/(height*.64))*(1.-smoothstep(height*.69,height*1.35,h));
  float ribbons=(.38+.42*folds+.20*thin)*(.53+.47*sheet);
  float base=exp(-pow(abs(h)/(.029*sqrt(uSize)+.005),2.));
  float fading=exp(-pow(abs(x+.065*j)/(.54+.065*j),4.));
  float a=(up*(.28+.49*ribbons)+base*.12)*fading*layerGate*uDensity*uStrength;
  a*=1.+.14*uAudio;
  vec3 colder=mix(uColor,vec3(.25,.18,.70),smoothstep(.01,height*.91,h)*(.46+.16*j));
  vec3 tint=mix(colder,vec3(.78,.97,.68),base*.20);
  // Accumulate straight color via local source-over, then unpremultiply for
  // the compositor's own ordinary source-over draw.
  a=clamp(a,0.,.75);rgb=tint*a+rgb*(1.-a);alpha=a+alpha*(1.-a);
 }
 gl_FragColor=vec4(rgb/max(alpha,1e-5),alpha);
}
`
