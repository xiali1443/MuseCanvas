export const quadV=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`
export const waterF=`
varying vec2 vUV;
uniform sampler2D uEnvironment;uniform vec2 uFit,uOffset;uniform vec3 uWater,uDefaultWater;
uniform float uTime,uMotion,uLight,uEnergy,uAspect;
void main(){
 vec2 uv=(vUV-.5)*uFit+.5+uOffset;
 // Surface shimmer is confined to upper water, not a full-screen warp.
 float surf=smoothstep(.78,.99,uv.y);
 vec2 ripple=vec2(.0027*sin(uv.x*47.+uv.y*31.+uTime*.7),.0018*sin(uv.x*32.-uTime*.53));
 vec3 c=texture2D(uEnvironment,uv+ripple*surf*uMotion*uLight).rgb;
 vec3 tint=clamp(uWater/max(uDefaultWater,vec3(.008)),vec3(.28),vec3(3.));
 c*=mix(vec3(1.),tint,.32);
 // Quiet local shaft scattering extends diagonally from water opening
 // and dissipates downwards. No flat polygon/opaque shaft shapes.
 vec2 p=(uv-vec2(.648,1.04))*vec2(1.777,1.);
 vec2 axis=normalize(vec2(-.28,-1.));
 float z=dot(p,axis),lateral=dot(p,vec2(-axis.y,axis.x));
 float a=lateral/(.18+max(z,0.));
 float beams=.46*exp(-pow((a+.30+.012*sin(uTime*.12))/.108,2.))
   +.56*exp(-pow((a-.04+.015*cos(uTime*.17))/.10,2.))
   +.24*exp(-pow((a-.34)/.14,2.));
 float fade=smoothstep(-.03,.08,z)*exp(-max(0.,z)*4.);
 float scattered=uLight*(.024+.006*uEnergy)*beams*fade;
 c+=vec3(.12,.42,.58)*scattered;
 gl_FragColor=vec4(c,1.);
}`
export const animalV=`varying vec2 vUV;void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
export const animalF=`
varying vec2 vUV;uniform sampler2D uTexture;
uniform float uKind,uDepth,uTime,uMotion,uGlow,uEnergy;
void main(){
 vec4 p=texture2D(uTexture,vUV);
 if(p.a<.004)discard;
 float alpha=p.a*smoothstep(.025,.20,p.a);
 vec3 c=p.rgb;
 float luminance=dot(c,vec3(.2126,.7152,.0722));
 // The generated tissue has real outer cutout alpha; make transparent
 // bell and frilled oral arms transmit water rather than render as opaque plastic.
 if(uKind>.5){
  float tissue=clamp(.40+.52*smoothstep(.10,.77,luminance),.40,.93);
  float golden=max(0.,c.r-c.b*.80);
  alpha*=clamp(tissue+.25*smoothstep(.07,.23,golden),.50,.98)*mix(.66,1.,uDepth);
  c*=mix(vec3(.47,.67,.77),vec3(.86,.91,1.),uDepth);
 }else{
  c*=vec3(.86,.94,.99);
 }
 // Tint only subtle painted highlight network rather than the whole screen.
 float veins=pow(1.-abs(sin(vUV.x*40.+sin(vUV.y*22.+uTime*.43)*1.4)),9.);
 float edgeWarm=smoothstep(.16,.62,luminance);
 c*=1.+uGlow*(.07+.045*uEnergy)*edgeWarm;
 c+=vec3(.18,.20,.12)*(veins*.018*uGlow)*(uMotion*.30+.70);
 // Suppress cyan/white fringe of low-alpha generated edges, keep inner highlight intact.
 float fringe=(1.-smoothstep(.18,.85,p.a))*.52;
 c=mix(c,c*vec3(.43,.63,.77),fringe);
 gl_FragColor=vec4(c,alpha);
}`
export const strandV=`
attribute float aAlpha;attribute float aCross;attribute float aProgress;
varying float vAlpha,vCross,vProgress;
void main(){vAlpha=aAlpha;vCross=aCross;vProgress=aProgress;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
export const strandF=`
varying float vAlpha,vCross,vProgress;uniform vec3 uBase,uTip;uniform float uGlow,uKind;
void main(){
 float edge=1.-smoothstep(.43,1.,abs(vCross));
 vec3 c=mix(uBase,uTip,smoothstep(.45,1.,vProgress));
 float a=vAlpha*edge;
 if(uKind>1.5){
  float core=exp(-pow(vCross/.46,2.));
  c=mix(uBase,uTip,smoothstep(.06,.73,vProgress));
  c=mix(c,vec3(.82,.73,.44),smoothstep(.87,1.,vProgress)*.63);
  c*=.63+.50*core+.12*uGlow;
 }
 else c*=.8+.2*uGlow;
 gl_FragColor=vec4(c,a);
}`
export const fishV=`
attribute vec4 aPose;attribute vec2 aPhaseDepth;uniform float uTime,uMotion;varying vec2 vUV;varying float vTail,vDepth;
void main(){
 vUV=uv;vDepth=aPhaseDepth.y;
 vec2 p=position.xy;vTail=sin(uTime*4.1+aPhaseDepth.x);
 p.y*=.31;p.y+=uMotion*.045*vTail*pow(max(0.,.22-p.x),1.6);
 float s=sin(aPose.w),c=cos(aPose.w);
 vec2 q=aPose.xy+vec2(c*p.x-s*p.y,s*p.x+c*p.y)*aPose.z;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(q,0.,1.);
}`
export const fishF=`
varying vec2 vUV;varying float vTail,vDepth;uniform float uGlow,uEnergy;
float soft(float v,float scale){return 1.-smoothstep(-scale,scale,v);}
void main(){
 vec2 p=vUV-.5;
 // Sleek painted spindle taper at snout, fork tail, dorsal and pelvic fins.
 float wide=.25*sqrt(max(0.,1.-pow((p.x-.065)/.354,2.)));
 float body=soft(abs(p.y+.028*sin(p.x*4.))-wide,.027)*smoothstep(-.32,-.24,p.x)*(1.-smoothstep(.39,.425,p.x));
 float tailW=mix(.06,.27,(1.-smoothstep(-.49,-.27,p.x)));
 float notch=.10*exp(-pow(p.y/.085,2.));
 float tail=soft(abs(p.y)-tailW,.023)*smoothstep(-.54,-.49,p.x-notch)*(1.-smoothstep(-.31,-.23,p.x));
 float topFin=soft(abs(p.x+.025+(p.y-.2)*.24)-(.14-.48*max(0.,p.y-.13)),.016)*smoothstep(.12,.18,p.y)*(1.-smoothstep(.35,.39,p.y));
 float bottomFin=soft(abs(p.x-.025+(-p.y-.1)*.28)-(.115-.38*max(0.,-p.y-.14)),.018)*smoothstep(.12,.18,-p.y)*(1.-smoothstep(.29,.33,-p.y));
 float mask=max(body,max(tail*.82,max(topFin*.63,bottomFin*.54)));
 if(mask<.008)discard;
 vec3 dorsal=vec3(.033,.10,.18),belly=vec3(.46,.27,.105),flank=vec3(.065,.29,.42);
 vec3 c=mix(dorsal,flank,exp(-pow((p.y-.02)/.15,2.))*.83);
 c=mix(c,belly,smoothstep(.01,.20,-p.y)*.8);
 float line=exp(-pow((p.y+.035+.06*p.x)/.042,2.))*smoothstep(-.32,-.1,p.x)*(1.-smoothstep(.29,.41,p.x));
 c+=vec3(.34,.40,.26)*line*(.60+.20*uGlow+.13*uEnergy);
 float eye=1.-smoothstep(.019,.04,length((p-vec2(.296,.015))*vec2(1.,.52)));
 c=mix(c,vec3(.018,.025,.04),eye*body);
 float eyeSpark=1.-smoothstep(.008,.019,length((p-vec2(.305,.031))*vec2(1.,.52)));
 c+=vec3(.75,.73,.58)*eyeSpark*.60;
 c=mix(c,vec3(.045,.17,.25),tail*(1.-body)*.62);
 gl_FragColor=vec4(c,mask*(.48+.38*vDepth));
}`
export const pointV=`
attribute float aSize;attribute float aAlpha;attribute vec3 aColor;
varying float vAlpha;varying vec3 vColor;uniform float uPixelHeight;
void main(){vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p;
 gl_PointSize=max(1.,min(48.,aSize*uPixelHeight));vAlpha=aAlpha;vColor=aColor;}
`
export const pointF=`
varying float vAlpha;varying vec3 vColor;
void main(){vec2 p=gl_PointCoord-.5;float d=dot(p,p);float glow=exp(-d*18.)*.35;float core=exp(-d*100.);
 float a=(glow+core*.7)*(1.-smoothstep(.16,.25,d))*vAlpha;
 gl_FragColor=vec4(vColor,a);}
`
