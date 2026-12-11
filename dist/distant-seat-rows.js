import {THREE,canvasTexture} from './kit.js';

const sectorCount=24;
const maximumRun=8;
const narrowSeatGap=.58;

// Bake only contiguous seats of one colour. Stairs and the edges of the
// club's lettering remain actual breaks in the row, even in the far view.
export function distantSeatRuns(seats){
 const runs=[];
 let run;
 for(const seat of seats){
  const previous=run?.last;
  if(!previous||run.count===maximumRun||previous.sector!==seat.sector||
     previous.y!==seat.y||previous.color!==seat.color||
     Math.hypot(previous.x-seat.x,previous.z-seat.z)>narrowSeatGap){
   run={first:seat,last:seat,count:0};runs.push(run);
  }
  run.last=seat;run.count++;
 }
 return runs;
}

export function buildDistantSeatRows(parent,seats){
 const rows=new THREE.Group();rows.name='Distant seating row surfaces';parent.add(rows);
 const texture=canvasTexture(32,64,(c,w,h)=>{
  const seat=c.createLinearGradient(0,0,0,h);
  seat.addColorStop(0,'#e9e9e9');seat.addColorStop(.12,'#ffffff');seat.addColorStop(.58,'#ededed');seat.addColorStop(.86,'#d8d8d8');seat.addColorStop(1,'#ababab');
  c.fillStyle=seat;c.fillRect(0,0,w,h);
  c.fillStyle='#929292';c.fillRect(0,0,2,h);c.fillRect(w-2,0,2,h);
 });
 texture.wrapS=THREE.RepeatWrapping;texture.anisotropy=4;
 const material=new THREE.MeshLambertMaterial({map:texture,vertexColors:true,side:THREE.DoubleSide});
 const color=new THREE.Color(),sets=Array.from({length:sectorCount},()=>({positions:[],colors:[],uv:[],indices:[],seats:0}));

 function edge(set,seat,direction,top,u){
  const nx=Math.sin(seat.yaw),nz=Math.cos(seat.yaw);
  const lateral=direction*.227,depth=top?.004:.248;
  set.positions.push(seat.x-nz*lateral+nx*depth,seat.y+(top?.79:.07),seat.z+nx*lateral+nz*depth);
  set.uv.push(u,top?1:0);set.colors.push(color.r,color.g,color.b);
 }
 for(const {first,last,count} of distantSeatRuns(seats)){
  const set=sets[first.sector],base=set.positions.length/3;
  color.setHex(first.color);
  edge(set,first,-1,false,0);edge(set,first,-1,true,0);
  edge(set,last,1,false,count);edge(set,last,1,true,count);
  set.indices.push(base,base+2,base+1,base+2,base+3,base+1);
  set.seats+=count;
 }
 return sets.map((set,index)=>{
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(set.positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(set.uv,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(set.colors,3));
  geometry.setIndex(set.indices);geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Distant seat rows · sector '+index;
  mesh.userData.seatCount=set.seats;mesh.visible=false;rows.add(mesh);
  return mesh;
 });
}
