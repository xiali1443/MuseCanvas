import * as THREE from 'three'
import type {PreparedScene,SceneFrame,SceneModule,SceneImages,SceneRenderStats} from '../../renderer/sceneTypes'
import {disposeSceneImages,loadSceneImages} from '../../renderer/sceneTypes'
import {checkAbort} from '../../renderer/assets'
import {resolveStarryFrame,starryParams,SOURCE_SIZE,type SourceRect} from './motion'
import {quadVertex,starryFragment} from './shaders'

/** Stable independent creative scene ID; the formerly proposed digital-echo
 * remains a separate historical design. No registry activation here. */
const urls={
  paint:new URL('../../../design/template-concepts/v11/05-starry-reverie-lake-D.png',import.meta.url).href,
  motion:new URL('../../assets/scenes/starry-reverie/motion-map-v11.png',import.meta.url).href,
  light:new URL('../../assets/scenes/starry-reverie/light-composition-map-v11.png',import.meta.url).href,
} as const
type Images=SceneImages<typeof urls>

export class StarryReverieScene implements PreparedScene {
  private readonly geometry=new THREE.PlaneGeometry(2,2)
  private readonly camera=new THREE.Camera()
  private readonly scene=new THREE.Scene()
  private readonly material:THREE.ShaderMaterial
  private disposed=false
  constructor(private readonly images:Images){
    // Source artwork alone is color. The two semantic field textures require
    // exact raw numeric interpretation; sRGB decoding would corrupt masks and vectors.
    for(const image of [images.motion,images.light]){
      image.texture.colorSpace=THREE.NoColorSpace
      image.texture.generateMipmaps=false
      image.texture.minFilter=THREE.LinearFilter
      image.texture.magFilter=THREE.LinearFilter
      image.texture.needsUpdate=true
    }
    images.paint.texture.generateMipmaps=true
    images.paint.texture.minFilter=THREE.LinearMipmapLinearFilter
    images.paint.texture.magFilter=THREE.LinearFilter
    images.paint.texture.needsUpdate=true
    this.material=new THREE.ShaderMaterial({
      vertexShader:quadVertex,fragmentShader:starryFragment,
      uniforms:{
        uPaint:{value:images.paint.texture},uMotionMap:{value:images.motion.texture},
        uLightMap:{value:images.light.texture},uSize:{value:new THREE.Vector2(images.paint.width,images.paint.height)},
        uSkyRect:{value:new THREE.Vector4()},uGroundRect:{value:new THREE.Vector4()},
        uLayered:{value:0},uMotion:{value:1},uTime:{value:0},uSeed:{value:0},uSkyFlow:{value:.58},
        uSpeed:{value:.65},uStarBreath:{value:.48},uWater:{value:.48},
        uLow:{value:0},uMid:{value:0},uHigh:{value:0},uAccent:{value:0},
      },
      depthWrite:false,depthTest:false,transparent:false,
      blending:THREE.NoBlending,toneMapped:false,
    })
    const quad=new THREE.Mesh(this.geometry,this.material)
    quad.frustumCulled=false;this.scene.add(quad)
  }
  render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats{
    if(this.disposed)throw Error('星夜场景已经关闭')
    const f=resolveStarryFrame(frame),u=this.material.uniforms
    const rect=(key:'uSkyRect'|'uGroundRect',r:SourceRect)=>
      (u[key]!.value as THREE.Vector4).set(r.x,r.y,r.width,r.height)
    rect('uSkyRect',f.composition.sky);rect('uGroundRect',f.composition.ground)
    u.uLayered!.value=f.composition.kind==='layered-coast'?1:0
    u.uTime!.value=f.timeSec;u.uMotion!.value=f.motion;u.uSeed!.value=f.seedPhase
    u.uSkyFlow!.value=f.skyFlow;u.uSpeed!.value=f.flowSpeed
    u.uStarBreath!.value=f.starBreath;u.uWater!.value=f.waterFlow
    u.uLow!.value=f.audioLow;u.uMid!.value=f.audioMid;u.uHigh!.value=f.audioHigh;u.uAccent!.value=f.audioAccent
    gl.render(this.scene,this.camera)
    return {points:0,vertices:this.geometry.getAttribute('position').count,details:{
      composition:f.composition.kind,sourcePaintings:1,authoredDataTextures:2,independentAnimatedRegions:3,
      stationaryForeground:true,reducedMotion:!f.motion,
      skySourceX:f.composition.sky.x,groundSourceX:f.composition.ground.x,
    }}
  }
  dispose(){
    if(this.disposed)return
    this.disposed=true;this.scene.clear();this.geometry.dispose();this.material.dispose()
    disposeSceneImages(this.images)
  }
}
export const sceneModule:SceneModule={
  templateId:'starry-reverie',
  params:starryParams,artStatus:'approved',
  async prepareScene(signal){
    const images=await loadSceneImages(urls,signal)
    try{
      checkAbort(signal)
      if(images.paint.width!==SOURCE_SIZE.width||images.paint.height!==SOURCE_SIZE.height||
         images.motion.width!==836||images.motion.height!==471||
         images.light.width!==836||images.light.height!==471)throw Error('星夜材质尺寸与已定稿画作不匹配')
      return new StarryReverieScene(images)
    }catch(e){disposeSceneImages(images);throw e}
  },
}
