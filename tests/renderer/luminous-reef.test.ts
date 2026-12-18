import {describe,it,expect} from 'vitest'
import type {SceneFrame} from '../../src/renderer/sceneTypes'
import {AnimalGrid,marineMotion,marineLayout,deformManta,deformJelly,toWorld,mantaTail,jellyTentacle,MANTA_ANCHORS,JELLY_ANCHORS} from '../../src/scenes/luminous-reef/geometry'
import {fishPoses,reefGeometry,plankton,planktonCount,planktonBoost,PLANKTON_CAPACITY} from '../../src/scenes/luminous-reef/renderables'
import {luminousReefScene} from '../../src/scenes/luminous-reef'
const baseFrame=(over:Partial<SceneFrame>={}):SceneFrame=>({
 timeSec:5,seed:17,aspect:16/9,pixelHeight:720,quality:'balanced',motion:'normal',
 params:{},audio:{time:5,energy:0,low:0,mid:0,high:0,onset:0,beatPulse:0,spectrum:Array(32).fill(0)},...over
})
const loud={time:5,energy:1,low:1,mid:1,high:1,onset:1,beatPulse:1,spectrum:Array(32).fill(1)}
const textureAspects={manta:2172/724,jelly:1199/1312}
function positions(g:AnimalGrid){return Array.from(g.geometry.getAttribute('position').array)}
function assertPositiveTriangles(g:AnimalGrid){const p=g.geometry.getAttribute('position'),idx=g.geometry.index!
 let min=Infinity
 for(let i=0;i<idx.count;i+=3){
  const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2)
  const signed=(p.getX(b)-p.getX(a))*(p.getY(c)-p.getY(a))-(p.getY(b)-p.getY(a))*(p.getX(c)-p.getX(a))
  min=Math.min(min,signed)
 }
 expect(min).toBeGreaterThan(1e-6)
}
describe('luminous reef real independent geometry',()=>{
 it('is an explicit new stable scene identity; no replacement of technical whale',()=>{
  expect(luminousReefScene.templateId).toBe('luminous-reef')
  expect(Object.keys(luminousReefScene.params)).not.toContain('whaleColor')
  expect(Object.keys(luminousReefScene.params)).toContain('jellyPulse')
 })
 it('manta independently flexes both fins relative to head and has continuous anchored tail',()=>{
  const f=baseFrame({timeSec:3}),m=marineMotion(f),other=marineMotion(baseFrame({timeSec:9}))
  const l=deformManta(MANTA_ANCHORS.leftWing,textureAspects.manta,m),r=deformManta(MANTA_ANCHORS.rightWing,textureAspects.manta,m),
   ll=deformManta(MANTA_ANCHORS.leftWing,textureAspects.manta,other),rr=deformManta(MANTA_ANCHORS.rightWing,textureAspects.manta,other),
   h=deformManta(MANTA_ANCHORS.head,textureAspects.manta,m),hh=deformManta(MANTA_ANCHORS.head,textureAspects.manta,other)
  expect(Math.abs(l.y-ll.y)).toBeGreaterThan(Math.abs(h.y-hh.y)+.005)
  expect(Math.abs(r.y-rr.y)).toBeGreaterThan(Math.abs(h.y-hh.y)+.005)
  expect(l.y-ll.y).not.toBeCloseTo(r.y-rr.y,4)
  const placement=marineLayout(f.aspect,m).manta,root=toWorld(deformManta(MANTA_ANCHORS.tailRoot,textureAspects.manta,m),placement)
  const path=mantaTail(placement,textureAspects.manta,m)
  expect(path[0]!.x).toBe(root.x);expect(path[0]!.y).toBe(root.y)
  expect(path[0]!.width).toBeGreaterThan(path.at(-1)!.width)
 })
 it('two jelly instances have different bell contraction and oral arm wave, tentacles anchored',()=>{
  const f=baseFrame({timeSec:3}),m=marineMotion(f),a=textureAspects.jelly,other=marineMotion(baseFrame({timeSec:9}))
  const crown=deformJelly(JELLY_ANCHORS.crown,a,m,0),rim=deformJelly(JELLY_ANCHORS.rightRim,a,m,0),oral=deformJelly(JELLY_ANCHORS.oralTip,a,m,0)
  const crown2=deformJelly(JELLY_ANCHORS.crown,a,other,0),rim2=deformJelly(JELLY_ANCHORS.rightRim,a,other,0),oral2=deformJelly(JELLY_ANCHORS.oralTip,a,other,0)
  expect(rim.x-crown.x).not.toBeCloseTo(rim2.x-crown2.x,4)
  expect(oral.x-crown.x).not.toBeCloseTo(oral2.x-crown2.x,4)
  expect(deformJelly(JELLY_ANCHORS.oralTip,a,m,0)).not.toEqual(deformJelly(JELLY_ANCHORS.oralTip,a,m,1))
  const at=marineLayout(f.aspect,m).jelly[0],p=jellyTentacle(at,a,m,0,3)
  expect(p[0]!.width).toBeGreaterThan(p.at(-1)!.width)
  expect(p[0]!.y).toBeGreaterThan(p.at(-1)!.y)
 })
 it('fixed time seek restores actual manta and jelly GPU position arrays',()=>{
  const g=new AnimalGrid(textureAspects.manta,84,28),j=new AnimalGrid(textureAspects.jelly,42,52),
   a=marineMotion(baseFrame({timeSec:1.33})),b=marineMotion(baseFrame({timeSec:14.71}))
  const draw=(m:ReturnType<typeof marineMotion>)=>{g.update(uv=>deformManta(uv,g.aspect,m));j.update(uv=>deformJelly(uv,j.aspect,m,0));return [positions(g),positions(j)]}
  const first=draw(a);expect(draw(b)).not.toEqual(first);expect(draw(a)).toEqual(first)
  g.dispose();j.dispose()
 })
 it('all real geometry triangles remain positive across seeded extreme samples',()=>{
  const ma=new AnimalGrid(textureAspects.manta,84,28),j1=new AnimalGrid(textureAspects.jelly,42,52),j2=new AnimalGrid(textureAspects.jelly,32,40)
  for(const seed of [0,21,573,59213])for(const timeSec of [0,.611,1.8,3.81,7.2,12.99,21.24,61.11]){
   const m=marineMotion(baseFrame({seed,timeSec,audio:loud,params:{mantaGlideSpeed:2,mantaWingFlex:1,jellyPulse:1,jellyDrift:1,audioResponse:1}}))
   ma.update(uv=>deformManta(uv,ma.aspect,m));j1.update(uv=>deformJelly(uv,j1.aspect,m,0));j2.update(uv=>deformJelly(uv,j2.aspect,m,1))
   for(const g of [ma,j1,j2])assertPositiveTriangles(g)
  }
  for(const g of [ma,j1,j2])g.dispose()
 })
 it('audio response zero gates even very loud input; reduced native motion is frozen',()=>{
  const a=marineMotion(baseFrame({params:{audioResponse:0}})),b=marineMotion(baseFrame({params:{audioResponse:0},audio:loud}))
  expect(deformManta(MANTA_ANCHORS.leftWing,3,a)).toEqual(deformManta(MANTA_ANCHORS.leftWing,3,b))
  expect(deformJelly(JELLY_ANCHORS.oralTip,textureAspects.jelly,a,0)).toEqual(deformJelly(JELLY_ANCHORS.oralTip,textureAspects.jelly,b,0))
  const r=marineMotion(baseFrame({motion:'reduced',timeSec:0})),s=marineMotion(baseFrame({motion:'reduced',timeSec:192,audio:loud}))
  expect(marineLayout(9/16,r)).toEqual(marineLayout(9/16,s))
  expect(deformJelly(JELLY_ANCHORS.oralTip,textureAspects.jelly,r,0)).toEqual(deformJelly(JELLY_ANCHORS.oralTip,textureAspects.jelly,s,0))
  const f=baseFrame(),layout=marineLayout(f.aspect,a)
  expect(fishPoses(layout,f,r,12)).toEqual(fishPoses(layout,f,s,12))
 })
 it('landscape, square and portrait keep opaque subject bounds (conservative full-source envelope)',()=>{
  for(const aspect of [16/9,1,9/16,390/844])for(const timeSec of [0,5,11]){
   const m=marineMotion(baseFrame({aspect,timeSec})),layout=marineLayout(aspect,m)
   for(const [at,ta] of [[layout.manta,textureAspects.manta],[layout.jelly[0],textureAspects.jelly],[layout.jelly[1],textureAspects.jelly]] as const){
    // Bound source silhouette and modest displacement; transparent outer margin may overestimate.
    expect(Math.abs(at.x)+at.height*ta*.52).toBeLessThan(aspect*.515)
    expect(Math.abs(at.y)+at.height*.52).toBeLessThan(.515)
   }
  }
 })
 it('reef anchors hold while individual tips sway, school remains coordinated and density real',()=>{
  const f=baseFrame(),m=marineMotion(f),b=marineMotion(baseFrame({timeSec:12}))
  const l=marineLayout(f.aspect,m),r=reefGeometry(l.reef,f,m,.4),s=reefGeometry(l.reef,f,b,.4)
  expect(r.curves[0]![0]).toEqual(s.curves[0]![0]);expect(r.curves[0]!.at(-1)).not.toEqual(s.curves[0]!.at(-1))
  const fish=fishPoses(l,f,m,12);expect(fish).toHaveLength(12);expect(fishPoses(l,f,m,0)).toHaveLength(0)
  expect(fish[0]!.x).toBeLessThan(fish.at(-1)!.x)
  expect(Math.max(...fish.map(p=>p.angle))-Math.min(...fish.map(p=>p.angle))).toBeLessThan(.2)
 })
 it('plankton density preserves lower half/default, increases bounded high-end populations and visibility without shuffling',()=>{
  const f=baseFrame(),m=marineMotion(f),dc=planktonCount('balanced',.25)
  expect(dc).toBe(16);expect(planktonCount('balanced',0)).toBe(0)
  expect(planktonCount('balanced',.5)).toBe(32);expect(planktonBoost(.5)).toBe(0)
  expect(planktonCount('balanced',1)).toBe(128)
  expect(planktonCount('high',1)).toBe(PLANKTON_CAPACITY)
  expect(planktonCount('low',1)).toBe(72)
  for(const quality of ['high','balanced','low'] as const){
   let prior=0
   for(let i=0;i<=100;i++){const count=planktonCount(quality,i/100);expect(count).toBeGreaterThanOrEqual(prior);expect(count).toBeLessThanOrEqual(PLANKTON_CAPACITY);prior=count}
  }
  const normal=plankton(f,m,dc,.25),half=plankton(f,m,32,.5),high=plankton(f,m,128,1)
  expect(normal).toEqual(half.slice(0,dc))
  for(let i=0;i<dc;i++){
   expect(high[i]!.x).toBe(normal[i]!.x);expect(high[i]!.y).toBe(normal[i]!.y)
   expect(high[i]!.size).toBeGreaterThan(normal[i]!.size*1.3);expect(high[i]!.alpha).toBeGreaterThan(normal[i]!.alpha*1.2)
  }
  for(const row of plankton(f,marineMotion(baseFrame({audio:loud,params:{audioResponse:1}})),PLANKTON_CAPACITY,1)){
   expect(row.size).toBeLessThan(.008);expect(row.alpha).toBeLessThan(.70)
  }
 })
})
