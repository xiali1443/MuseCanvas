import * as THREE from 'three'
import {bloomRandom} from './state'

export const PETAL_COUNT=24
/** Four irregular whorls, modeled as individual parametric surfaces.
 * aShape holds angle, length, half-width, vertical cup.
 * aStyle holds root radius, root lift, phase, normalized whorl index.
 * Mesh topology and positions are deterministic, independent of clock/frame.
 */
export function makePetals(rows:number,cols:number){
 const vertices:number[]=[],uvs:number[]=[],shape:number[]=[],style:number[]=[],index:number[]=[]
 const rings=[
  {n:7,offset:.27,length:3.05,width:1.40,cup:.42,root:.32,lift:.02},
  {n:6,offset:.64,length:2.58,width:1.12,cup:.86,root:.30,lift:.10},
  {n:6,offset:.08,length:1.95,width:.88,cup:1.20,root:.24,lift:.12},
  {n:5,offset:.45,length:1.40,width:.61,cup:1.42,root:.23,lift:.13},
 ]
 let petal=0
 for(let ring=0;ring<rings.length;ring++){
  const r=rings[ring]!
  for(let i=0;i<r.n;i++,petal++){
   const noise=(j:number)=>bloomRandom(44123+petal*599+j*771)
   const angle=(i/r.n)*Math.PI*2+r.offset+(noise(1)-.5)*.24
   const len=r.length*(.88+.23*noise(2))
   const width=r.width*(.88+.22*noise(3))
   // Shorter front petals reveal actual stamens; taller rear petals cup light.
   const cup=r.cup*(.88+.22*noise(4))*(1-.29*Math.max(0,Math.sin(angle)))
   const root=r.root*(.88+.23*noise(5)),lift=r.lift+.032*(noise(6)-.5)
   const phase=noise(7)*Math.PI*2
   const start=vertices.length/3
   for(let u=0;u<=rows;u++)for(let v=0;v<=cols;v++){
    vertices.push(0,0,0);uvs.push(v/cols,u/rows)
    shape.push(angle,len,width,cup);style.push(root,lift,phase,ring/3)
   }
   for(let u=0;u<rows;u++)for(let v=0;v<cols;v++){
    const a=start+u*(cols+1)+v,b=a+1,c=a+cols+1,d=c+1
    index.push(a,b,c,b,d,c)
   }
  }
 }
 const geo=new THREE.BufferGeometry()
 geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
 geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
 geo.setAttribute('aShape',new THREE.Float32BufferAttribute(shape,4))
 geo.setAttribute('aStyle',new THREE.Float32BufferAttribute(style,4))
 geo.setIndex(index)
 return geo
}
/** Grainy pollen heads; grain is modeled in geometry rather than painted. */
export function makeAnther(){
 const g=new THREE.SphereGeometry(1,12,10),p=g.attributes.position as THREE.BufferAttribute
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  // Function of position means all coincident seam vertices match.
  const bump=1+.045*Math.sin(x*25+y*23+z*14)*Math.sin(y*32-z*13+x*9)+.029*Math.sin(z*31-y*19)
  p.setXYZ(i,x*bump,y*bump,z*bump)
 }
 g.computeVertexNormals()
 return g
}
