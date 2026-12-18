// All lighting operates in the compositor's working linear RGB. Texture maps
// decode hardware sRGB; no local display/sRGB transform or animated exposure.
export const surfaceV = /* glsl */`
varying vec3 vP;
varying vec3 vN;
varying vec2 vUV;
void main(){
 vec4 world=modelMatrix*vec4(position,1.);
 vP=world.xyz;
 vN=normalize(mat3(modelMatrix)*normal);
 vUV=uv;
 gl_Position=projectionMatrix*viewMatrix*world;
}`;
export const surfaceF = /* glsl */`
uniform int uKind; // table, walnut, deck, brass, vinyl, paper, rubber, platter, emissive
uniform sampler2D uWalnut;
uniform sampler2D uBrush;
uniform sampler2D uArt;
uniform sampler2D uFallbackArt;
uniform vec2 uArtFit;
uniform vec3 uTint;
uniform vec3 uLabelTint;
uniform vec3 uSleeve;
uniform vec3 uStylus;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform float uLight;
uniform float uWarmth;
uniform float uShift;
uniform float uAudio;
uniform float uGrooveLift;
uniform float uTrebleLift;
uniform float uBeatLift;
uniform float uPatina;
uniform bool uLabel;
uniform bool uCover;
uniform bool uSleeveVisible;
varying vec3 vP;
varying vec3 vN;
varying vec2 vUV;
const vec2 record=vec2(-.61,.08);
const vec2 pivot=vec2(1.71,-1.33);

float boxDist(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
float segDist(vec2 p,vec2 a,vec2 b){vec2 q=b-a;return length(p-a-q*clamp(dot(p-a,q)/dot(q,q),0.,1.));}
float filteredWave(float f){float w=max(.001,fwidth(f)*.5);return sin(f)*(w<3.14159?sin(w)/w:0.);}
float castShadow(vec3 n){
 vec4 p=uShadowMatrix*vec4(vP+n*.021,1.);
 vec3 uvw=p.xyz/p.w*.5+.5;
 if(uvw.x<=0.||uvw.x>=1.||uvw.y<=0.||uvw.y>=1.||uvw.z>=1.)return 1.;
 float sum=0.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
  float d=texture2D(uShadowMap,uvw.xy+vec2(float(x),float(y))*uShadowTexel*2.15).r;
  float bias=.00128+.0010*(1.-abs(dot(n,normalize(vec3(-.53,.76,-.38)))));
  sum+=step(uvw.z-bias,d);
 }
 return sum/9.;
}
// The surrounding room is represented by a broad rear-left window and a
// dim interior. Reflect the true surface/view ray into this analytic room;
// roughness softens its edges, preserving the shape of the emitter on metal.
float windowReflection(vec3 p,vec3 R,float rough){
 const vec3 wn=vec3(.55,0.,.835);
 const vec3 tangent=vec3(.835,0.,-.55);
 vec3 center=vec3(-3.1,4.2,-4.2);
 float nd=dot(R,wn);
 if(nd>-.035)return 0.;
 float t=dot(center-p,wn)/nd;
 if(t<0.)return 0.;
 vec3 q=p+t*R-center;
 float x=dot(q,tangent), y=q.y;
 float blur=.16+rough*1.95;
 float w=(1.-smoothstep(4.55-blur,4.55+blur,abs(x)))*(1.-smoothstep(3.1-blur,3.1+blur,abs(y)));
 float mullion=.40+.60*smoothstep(.075,.27+blur*.15,abs(x+.62));
 float rail=.58+.42*smoothstep(.06,.19+blur*.16,abs(y+.12));
 return w*mullion*rail;
}
float ggx(float nDotH,float rough){
 float aa=max(.001,pow(rough,4.));
 float d=nDotH*nDotH*(aa-1.)+1.;
 return aa/(3.14159265*d*d);
}
float ambientShadow(){
 if(uKind==0){
   float d=boxDist(vP.xz-vec2(.09,.11),vec2(2.29,1.9));
   float s=.53+.47*smoothstep(-.025,.48,d);
   float ds=boxDist(vP.xz-vec2(.27,.28),vec2(2.39,2.01));
   s*=.64+.36*smoothstep(.0,.45,ds);
   if(uSleeveVisible){
    vec2 p=vP.xz-uSleeve.xy-vec2(.07,.1);
    float c=cos(uSleeve.z),n=sin(uSleeve.z);
    p=mat2(c,n,-n,c)*p;
    s*=.72+.28*smoothstep(-.025,.23,boxDist(p,vec2(1.25,1.25)));
   }
   return s;
 }
 if(uKind==2){
   float d=length(vP.xz-record-vec2(.045,.055))-1.70;
   float s=.51+.49*smoothstep(-.025,.20,d);
   s*=.69+.31*smoothstep(.32,.72,length(vP.xz-pivot-vec2(.04,.07)));
   return s;
 }
 if(uKind==4){
   float d=segDist(vP.xz-vec2(.07,.07),pivot,uStylus.xz);
   return .68+.32*smoothstep(.02,.16,d);
 }
 return 1.;
}
void main(){
 vec3 n=normalize(vN),v=normalize(cameraPosition-vP);
 vec3 l=normalize(vec3(-.53,.76,-.38));
 vec3 h=normalize(l+v);
 vec3 hot=mix(vec3(1.,.92,.76),vec3(1.,.49,.15),uWarmth);
 vec3 amb=mix(vec3(.41,.46,.49),vec3(.58,.37,.24),uWarmth);
 // Window projection uses broad, softly-edged architectural panes instead of
 // rapidly pulsing screen-space bands.
 float pane=dot(vP.xz,vec2(.84,-.54))+vP.y*.35+uShift;
 float cross=dot(vP.xz,vec2(.42,.91))+vP.y*.21;
 float stripe=smoothstep(-.15,.24,abs(pane+2.47)-.23);
 float stripe2=smoothstep(-.13,.22,abs(pane+.04)-.13);
 float crossbar=smoothstep(-.19,.27,abs(cross-1.31)-.18);
 float rail=smoothstep(-.19,.28,abs(cross+2.10)-.19);
 float largeWindow=.17+.83*(1.-smoothstep(-1.7,2.55,pane));
 float leafPattern=.85+.15*sin(2.3*cross+1.1*sin(2.8*pane));
 float gobo=(.33+.67*stripe*stripe2*crossbar*rail)*largeWindow*leafPattern;
 float dLight=max(dot(n,l),0.);
 float sky=.34+.66*max(n.y,0.);
 float shadow=ambientShadow();
 float shadowLight=castShadow(n);
 float sun=(.21+uLight*2.02+uAudio)*gobo*mix(.28,1.,shadowLight);
 float spec=max(dot(n,h),0.);
 vec3 result=vec3(0.);
 // Brushed wood: texture coordinates follow the real grain direction on all
 // faces; the top is xz, front/side are xy/zy.
 if(uKind==0||uKind==1){
   vec2 uv=vec2(mix(vP.x,vP.z,abs(n.x)),mix(vP.y*1.12,vP.z,abs(n.y)))*vec2(.12,.18);
   if(uKind==1){uv*=1.9;uv+=vec2(.23,.36);}
   vec3 wood=texture2D(uWalnut,uv).rgb;
   wood=mix(vec3(.054,.019,.007),wood,.56+uPatina*.34);
   float window=windowReflection(vP,reflect(-v,n),.66);
   float gloss=pow(1.-max(0.,dot(n,v)),4.);
   float polish=pow(spec,26.)*.34+pow(spec,8.)*.024+window*(.024+.035*gloss)*(.52+uLight*.67);
   float edge= uKind==0 ? .68+.32*(1.-smoothstep(2.,8.,length(vP.xz))) : .90+.10*abs(n.y);
   float woodAmbient=uKind==0?.57:.68;
   float warmBounce=.32+.23*max(n.y,0.);
   result=(wood*(amb*(woodAmbient+.53*sky)+hot*sun*dLight*2.20+vec3(.16,.08,.032)*warmBounce)+hot*sun*polish*(.90+wood.r*.85))*shadow*edge;
 }else if(uKind==2||uKind==3||uKind==7){
   float brush=texture2D(uBrush,vUV*vec2(2.7,1.8)).r;
   float fineBrush=texture2D(uBrush,vUV*vec2(6.3,4.7)+vec2(.14,.37)).r;
   float coarseBrush=texture2D(uBrush,vUV*vec2(.77,.8)).r;
   float micro=(brush-.25)*(.15+uPatina*.28)+(fineBrush-.25)*.07;
   float rough=clamp((uKind==2?.34:uKind==7?.22:.17)+(coarseBrush-.23)*.20*uPatina,.12,.47);
   vec3 reflected=reflect(-v,n);
   float window=windowReflection(vP,reflected,rough);
   float key=pow(max(dot(reflected,normalize(vec3(-.64,.71,-.29))),0.),mix(45.,10.,rough));
   float strip=exp(-pow((reflected.x+.30)*mix(13.,6.,rough),2.))*smoothstep(-.66,.63,reflected.y);
   float whiteFill=pow(max(dot(reflected,normalize(vec3(.62,.62,.48))),0.),mix(29.,8.,rough));
   float slimHighlight=exp(-pow((reflected.z-.24)*14.,2.))*smoothstep(-.45,.88,reflected.y)*smoothstep(-.9,.14,reflected.x);
   float soft=pow(max(dot(reflected,normalize(vec3(-.82,.42,.34))),0.),5.);
   float roomFloor=.055+.11*max(0.,reflected.y);
   vec3 reflectedLight=vec3(.095,.077,.059)+hot*(roomFloor+.82*window+.46*key+.27*strip+.17*soft)+vec3(.60,.55,.47)*whiteFill+vec3(.54,.43,.29)*slimHighlight;
   float facing=clamp(dot(n,v),0.,1.);
   vec3 F=uTint+(vec3(1.)-uTint)*pow(1.-facing,5.);
   float direct=clamp(ggx(spec,rough)*max(dLight,0.)*.095,0.,1.15);
   float ring=filteredWave(vUV.x*360.)*.038+filteredWave(vUV.y*195.)*.020;
   if(uKind==2){
     // Old brushed plate: softer reflected emitter, micro-scale brushed lines,
     // and warm diffuse oxidation mixed with metal.
     vec3 patinaTint=uTint*(.12+.18*sky+sun*dLight*.32);
     result=patinaTint+F*reflectedLight*.61+hot*F*(direct*sun*.77+sun*pow(spec,18.)*.14);
     result*=1.+micro*2.2+(coarseBrush-.25)*uPatina*.12;
   }else{
     result=F*reflectedLight+hot*F*direct*sun+uTint*(.038+sun*dLight*.075);
     if(n.y>.82){
      vec2 rr=normalize(vUV-.5+vec2(.00001));
      float rad=pow(abs(dot(rr,normalize(vec2(.7,-.45)))),16.);
      float machined=.55+.45*filteredWave(length(vUV-.5)*540.);
      result+=hot*rad*.24*(.47+.53*machined);
     }
     result*=1.+micro+ring*uPatina;
   }
   if(uKind==7&&abs(n.y)<.36){
     // Machined strobe rows around the rotating platter's true cylindrical rim.
     float cell=abs(fract(vUV.x*105.)-.50);
     float row=abs(fract(vUV.y*3.)-.50);
     float dotMark=(1.-smoothstep(.16,.29,cell))*(1.-smoothstep(.09,.16,row));
     dotMark*=1.-smoothstep(.18,.75,fwidth(vUV.x*105.));
     result*=1.-.40*dotMark;
   }
   result*=shadow;
 }else if(uKind==4){
   vec2 radial=vP.xz-record;
   float radius=length(radial);
   vec2 r=radial/max(.001,radius),side=vec2(-r.y,r.x);
   // Directional anisotropy across concentric microgrooves; broad bands are
   // mastering track separations. Fade frequencies beyond the pixel Nyquist limit.
   float grooves=filteredWave(radius*510.+sin(atan(vUV.y-.5,vUV.x-.5)*7.)*.11);
   float fine=filteredWave(radius*1120.+sin(radius*49.)*1.3);
   float band=filteredWave(radius*197.+sin(radius*21.)*.85);
   float mastering=pow(.5+.5*sin(radius*30.6+.77*sin(radius*8.)),27.);
   float az=abs(dot(r,normalize(h.xz+vec2(.001))));
   float az2=abs(dot(r,normalize(vec2(.9,-.25))));
   float lobe=pow(az,37.)*.86+pow(az,12.)*.10+pow(az2,53.)*.10;
   float azDetail=sin(atan(vUV.y-.5,vUV.x-.5)*13.+radius*14.)*.04;
   float ridges=(.46+.32*grooves+.13*fine+.027*band)*(1.-.38*mastering);
   float reflection=(.53*sun+.03)*lobe*(.24+1.45*ridges);
   float gloss=1.+azDetail*(.25+.75*uPatina);
   float vinylMicro=(texture2D(uBrush,vUV*2.7).r-.25)*.0014*uPatina;
   float vinylBase=.0039+.0033*ridges+.0006*mastering+vinylMicro;
   result=vec3(vinylBase*.96,vinylBase,vinylBase*1.025)*(.65+.42*sky)
        +hot*reflection*gloss*shadow+vec3(.014,.016,.021)*pow(az2,17.)*(.44+.45*ridges);
   // Preserve the approved path exactly when the authored supplementary
   // response is off. Modulate only the real, shadowed groove reflection.
   if(uGrooveLift>0.)result+=hot*reflection*gloss*shadow*uGrooveLift;
   // Treble brings out the existing blue-grey secondary groove reflection;
   // genuine beats only slightly lift the playable outer grooves.
   if(uTrebleLift>0.)result+=vec3(.014,.016,.021)*pow(az2,17.)*(.44+.45*ridges)*uTrebleLift;
   if(uBeatLift>0.)result+=hot*reflection*gloss*shadow*uBeatLift
        *smoothstep(1.02,1.38,radius)*(1.-smoothstep(1.53,1.64,radius));
   result+=hot*pow(spec,38.)*.022*sun;
 }else if(uKind==5){
   vec4 fallback=texture2D(uFallbackArt,vUV);
   vec4 art=texture2D(uArt,(vUV-.5)*uArtFit+.5);
   vec3 paper=mix(fallback.rgb,art.rgb,uCover?art.a:0.);
   if(uLabel&&!uCover){
    float dark=smoothstep(.016,.23,dot(paper,vec3(.2126,.7152,.0722)));
    paper=mix(paper,paper*clamp(uLabelTint/vec3(.479,.112,.041),vec3(.15),vec3(3.5)),dark*.85);
   }
   float warm=.78+.22*gobo;
   result=paper*(amb*.72+vec3(.24,.21,.19)+hot*sun*.52*dLight)*warm;
 }else if(uKind==6){
   result=uTint*(.29+.33*sky+hot*.42*sun*dLight)+hot*pow(spec,20.)*.012*sun;
 }else{
   // Steady pilot light, gentle true measured audio response (never flashes).
   result=uTint*(.75+uAudio*1.3)+hot*.045*sun;
 }
 // Filmic shoulder is scene-local material response, not final screen gamma.
 result=result/(1.+max(vec3(0.),result-.55)*.82);
 gl_FragColor=vec4(max(result,vec3(0.)),1.);
}`;
export const dustV=`
uniform float uSize;
attribute float aOpacity;
varying float vOpacity;
void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 gl_PointSize=uSize*(.72+aOpacity*.52);vOpacity=aOpacity;}
`;
export const dustF=`
uniform float uAlpha;
varying float vOpacity;
void main(){float d=length(gl_PointCoord-.5)*2.;
 float f=1.-smoothstep(.03,1.,d);
 gl_FragColor=vec4(.92,.67,.36,f*f*vOpacity*uAlpha);}
`;
export const copyV=`
varying vec2 vUV;
void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
export const copyF=`
uniform sampler2D uTexture;
varying vec2 vUV;
void main(){gl_FragColor=vec4(texture2D(uTexture,vUV).rgb,1.);}
`;
