export const petalVertex=`
attribute vec4 aShape,aStyle;
varying vec2 vUv;varying vec3 vWorld,vNormal,vTangent;varying vec4 vArt;
uniform float uTime,uOpen,uFlutter,uSeed,uMotion;
const float PI=3.14159265359;
vec3 petal(vec2 coords){
 float u=clamp(coords.y,0.,1.),s=clamp(coords.x*2.-1.,-1.,1.);
 float theta=aShape.x+.065*sin(aStyle.z+uSeed);
 float len=aShape.y,w=aShape.z,cup=aShape.w;
 float ring=aStyle.w,phase=aStyle.z+uSeed;
 float tip=pow(u,2.35),edge=pow(abs(s),2.25);
 float open=uOpen;
 // A radial cup with asymmetrical broad lip: edges bend backward at tip.
 float pShape=max(.00002,sin(PI*pow(u,1.43)));
 float span=(.020+.980*pow(pShape,.365))*w;
 float lane=s*span*(1.+.067*sin(u*8.6+phase+s*.87));
 float r=aStyle.x+len*(u*(.72+.36*open)-.115*edge*tip);
 r+=len*.018*sin(s*5.6+phase*.8)*pow(u,3.)*sin(PI*u);
 r-=(.042+.075*ring)*len*(1.-open)*tip;
 // Upright inner cups and lower open outer skirts. The late curve folds
 // outward/down rather than hinging a rigid postcard at the flower base.
 float y=aStyle.y+cup*pow(u,.82);
 y+=(1.-open)*len*.33*pow(u,1.55);
 y-=len*(.10+.11*open)*(1.-ring*.58)*pow(u,2.8);
 y+=len*.068*pow(abs(s),1.7)*sin(PI*u*.90);
 y+=len*.062*sin(u*4.4+phase)*sin(PI*u);
 float roll=pow(abs(s),2.6)*pow(u,1.3)*(.08+.055*sin(phase));
 y+=roll*sin(u*12.+phase+s*2.1)*sin(PI*u);
 y+=.079*tip*sin(s*6.4+phase)*(.7+.3*ring)*sin(PI*u);
 // Genuine localized flutter deforms rim/pleats, not whole flower motion.
 float wave=sin(u*9.8+s*4.6+.75*uTime+phase)*sin(PI*u*.68);
 y+=wave*uFlutter*(.042+.095*edge+.068*tip)*uMotion*(.20+.80*sin(PI*u));
 r+=sin(uTime*.62+phase+s*2.2)*uFlutter*.034*tip*uMotion;
 float c=cos(theta),d=sin(theta);
 return vec3(r*c-lane*d,y,r*d+lane*c);
}
void main(){
 vUv=uv;vWorld=petal(uv);
 vec3 along=petal(uv+vec2(0.,.0015))-petal(uv-vec2(0.,.0015));
 vec3 across=petal(uv+vec2(.0015,0.))-petal(uv-vec2(.0015,0.));
 vNormal=normalize(cross(across,along));vTangent=normalize(along);
 vArt=vec4(aStyle.w,aStyle.z,aShape.x,aShape.y);
 gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`
export const petalFragment=`
varying vec2 vUv;varying vec3 vWorld,vNormal,vTangent;varying vec4 vArt;
uniform sampler2D uFiber,uShadowDepth;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform vec3 uPetalColor;
uniform float uBacklight,uSeed,uTime,uCenterLight;
float visibility(vec3 normal,vec3 light){
 vec4 p=uShadowMatrix*vec4(vWorld,1.);
 vec3 uv=p.xyz/p.w*.5+.5;
 if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))return 1.;
 float bias=.0011+.0014*(1.-abs(dot(normal,light)));
 float lit=0.;
 for(int iy=-1;iy<=1;iy++)for(int ix=-1;ix<=1;ix++){
  float dep=texture2D(uShadowDepth,uv.xy+vec2(float(ix),float(iy))*uShadowTexel*1.45).r;
  lit+=step(uv.z-bias,dep);
 }
 return lit/9.;
}
void main(){
 float u=vUv.y,s=vUv.x*2.-1.,ring=vArt.x,phase=vArt.y+uSeed;
 vec3 baseNormal=normalize(vNormal);
 if(!gl_FrontFacing)baseNormal*=-1.;
 vec3 T=normalize(vTangent),B=normalize(cross(baseNormal,T));
 vec3 texel=texture2D(uFiber,vec2(vUv.x+sin(phase)*.036,vUv.y)).rgb;
 vec3 N=normalize(baseNormal+B*(texel.g-.5)*3.5+T*(texel.b-.5)*3.4);
 vec3 V=normalize(cameraPosition-vWorld);
 vec3 key=normalize(vec3(-.72,.68,-.62));vec3 fill=normalize(vec3(.15,.66,.77));
 float rootFade=smoothstep(.06,.64,u);
 float edge=max(smoothstep(.83,1.,abs(s))*sin(3.14159*u),smoothstep(.91,1.,u));
 float rim=pow(1.-abs(dot(N,V)),2.2);
 float direct=max(0.,dot(N,key));
 float wrap=pow(max(0.,dot(N,key)*.6+.40),1.6);
 float front=max(0.,dot(N,fill));
 float through=pow(max(0.,dot(-N,key)*.65+.35),1.5);
 float vis=visibility(baseNormal,key);
 // Overlapping organic surfaces cast their own depth-map shadows.
 float contact=.36+.64*smoothstep(.035,.56,u);
 float shaded=mix(.25,1.,vis);
 float locWarm=exp(-dot(vWorld.xz,vWorld.xz)*.5);
 vec3 rose=uPetalColor*(.82+.25*rootFade);
 vec3 pale=mix(uPetalColor,vec3(.98,.80,.67),.69);
 vec3 deep=uPetalColor*vec3(.41,.23,.31);
 vec3 albedo=mix(deep,rose,smoothstep(.0,.44,u));
 albedo=mix(albedo,pale,smoothstep(.40,1.,u)*(.36+.33*edge));
 albedo*=.88+.28*(texel.r-.25)+.065*sin(phase*1.7+ring);
 albedo=mix(albedo,albedo*vec3(1.08,.86,.90),locWarm*.26);
 vec3 ambient=vec3(.115,.075,.130)*(.74+.26*rootFade);
 vec3 keyLight=vec3(.94,.77,.64)*(direct*.60+wrap*.30)*shaded;
 vec3 fillLight=vec3(.39,.34,.41)*front;
 vec3 c=albedo*(ambient+keyLight+fillLight)*contact;
 // Thin, warm forward and back scattering. Thicker roots stay deep;
 // translucent contour and transmitted cream key respond to backlight.
 vec3 trans=vec3(.98,.48,.275);
 float thin=(.20+.8*rootFade)*(.35+.65*max(edge,through*.76));
 float throughLit=(.27+.73*vis);
 c+=mix(albedo,trans,.56)*(through*.28+rim*.055+edge*.19)*uBacklight*thin*throughLit;
 vec3 H=normalize(key+V);
 float sheen=pow(max(0.,dot(N,H)),11.);
 float spec=pow(max(0.,dot(N,H)),35.);
 c+=vec3(1.,.79,.68)*(sheen*.095+spec*.066)*(.55+.45*rootFade)*shaded*(.88+.27*texel.r);
 c+=vec3(.75,.52,.42)*max(0.,texel.r-.46)*wrap*.09*shaded;
 float lip=max(smoothstep(.986,1.,u),smoothstep(.979,1.,abs(s))*sin(3.14159*u));
 c+=vec3(.95,.72,.57)*lip*(.015+.17*uBacklight)*(.15+.85*max(through,wrap))*throughLit;
 c+=vec3(.60,.24,.075)*locWarm*(.015+.017*uCenterLight)*(1.-edge*.4);
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
}`
export const quadVertex=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
export const atmosphereFragment=`
varying vec2 vUv;
uniform float uAspect,uGlow;
void main(){
 vec2 p=vec2((vUv.x-.5)*uAspect,vUv.y-.5);
 vec3 c=vec3(.0033,.0018,.0034);
 float vignette=exp(-dot(p*vec2(1.15,1.7),p*vec2(1.15,1.7))*2.9);
 c+=vec3(.008,.0035,.006)*vignette;
 float amber=exp(-pow((p.x+.39)*2.0,2.)-pow((p.y-.28)*2.8,2.));
 c+=vec3(.009,.005,.002)*amber*uGlow;
 gl_FragColor=vec4(c,1.);
}`
export const pollenVertex=`
attribute float aSize,aAlpha;varying float vAlpha;
uniform float uPixels;
void main(){
 vAlpha=aAlpha;vec4 viewPos=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*viewPos;
 gl_PointSize=clamp(aSize*uPixels*4.6,1.1,19.);
}`
export const pollenFragment=`
varying float vAlpha;
void main(){
 float r=length(gl_PointCoord-.5)*2.;
 float core=exp(-r*r*13.);float halo=exp(-r*r*4.5)*.25;
 float alpha=(core+halo)*vAlpha*(1.-smoothstep(.80,1.,r));
 gl_FragColor=vec4(vec3(.97,.62,.27),alpha);
}`
export const copyFragment=`varying vec2 vUv;uniform sampler2D uTex;void main(){gl_FragColor=texture2D(uTex,vUv);}`
