import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,next){return s==='three'?{url:new URL('../dist/vendor/three.module.js',import.meta.url).href,shortCircuit:true}:next(s,c);}});
const context=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),measureText:t=>({width:String(t).length*20}),getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>k in o?o[k]:()=>{}});
globalThis.document={body:{dataset:{}},createElement:()=>({width:0,height:0,getContext:()=>context}),createElementNS:()=>{const listeners={};return{addEventListener:(k,f)=>listeners[k]=f,removeEventListener(){},set src(value){queueMicrotask(()=>listeners.load?.call(this));}};}};
const {THREE,loadBrandAssets,superpoint}=await import('../dist/kit.js');await loadBrandAssets();
const {buildStadium}=await import('../dist/stadium.js');
const {partitionStaticMesh}=await import('../dist/spatial-batches.js');
const {freezeArchitecture}=await import('../dist/scene-budget.js');
const {bowlOpening}=await import('../dist/tour-route.js');
const {createCrowdLayout}=await import('../dist/crowd-layout.js');
const {accessStairs,ACCESS_BASE,ACCESS_TOP}=await import('../dist/access-layout.js');
const {fitoutVolumes}=await import('../dist/room-volumes.js');
const {buildWalkBuilding}=await import('../dist/walk-building.js');
const {upperAislePoint,upperAisleEntry,upperThresholdFoot,upperThresholdLanding,upperTierThreshold,upperAisleTreadHeight,inUpperSeatReveal}=await import('../dist/building-layout.js');
const {floorHeight}=await import('../dist/navigation.js');
const {distantSeatRuns}=await import('../dist/distant-seat-rows.js');
const scene=new THREE.Scene(),stadium=buildStadium(scene),triangles=o=>(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
function meshes(root){const result=[];root.traverse(o=>{if(o.isMesh)result.push(o);});return result;}
const upper=meshes(stadium.roof).filter(o=>o.name.startsWith('ETFE upper roof section'));
const decks=stadium.bowl.getObjectByName('Seating decks and risers'),lining=stadium.roof.getObjectByName('Continuous ribbed inner roof canopy'),trusses=stadium.roof.getObjectByName('Radial roof trusses and compression rings'),rails=stadium.bowl.getObjectByName('Continuous stair handrails beside clear walking aisles');
const ringMeshes=[...upper,...meshes(decks),...meshes(lining),...meshes(trusses),...meshes(rails)];

test('the divided static rings keep their triangles and shared depth material',()=>{
 assert.equal(upper.length,32);assert.equal(upper.reduce((n,o)=>n+triangles(o),0),111360);
 for(const [group,count]of [[decks,67750],[lining,10208],[trusses,23904],[rails,48096]]){assert.ok(group);assert.equal(meshes(group).length,16);assert.equal(meshes(group).reduce((n,o)=>n+triangles(o),0),count);}
 assert.equal(ringMeshes.reduce((n,o)=>n+triangles(o),0),261318);
 assert.ok(upper.every(o=>o.castShadow&&o.customDepthMaterial===upper[0].customDepthMaterial));assert.ok(meshes(lining).every(o=>o.castShadow&&o.receiveShadow));
 const plainSeats=stadium.bowl.children.filter(o=>o.isInstancedMesh&&o.instanceColor&&o.count>384);assert.equal(plainSeats.length,24,'the existing seat sectors are untouched');
 assert.equal(stadium.matchBall.isMesh,true);assert.ok(stadium.matchBall.geometry.attributes.position.count>1000,'dynamic ball is not spatially divided');
});

test('distant rows preserve all seats and stop at aisles, paint changes and sector boundaries',()=>{
 const rows=stadium.bowl.getObjectByName('Distant seating row surfaces');
 assert.equal(rows.children.reduce((total,mesh)=>total+mesh.userData.seatCount,0),stadium.seatCount);
 assert.ok(rows.children.reduce((total,mesh)=>total+triangles(mesh),0)<stadium.seatCount*.6);
 const seats=[0,.5,1,2,2.5,3].map((x,i)=>({x,y:8,z:0,color:i>=4?1:0,sector:i===5?1:0}));
 assert.deepEqual(distantSeatRuns(seats).map(run=>[run.first.x,run.last.x,run.count]),[[0,1,3],[2,2,1],[2.5,2.5,1],[3,3,1]]);
});

test('the mobile upper exit replaces far draws while keeping nearby seats and restoring full views',()=>{
 const saved=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,4500);
 camera.position.set(102.82,41.7,-36.5);camera.lookAt(0,0,-12);camera.updateMatrixWorld();
 const rows=stadium.bowl.getObjectByName('Distant seating row surfaces').children;
 const originals=stadium.bowl.children.filter(o=>o.isInstancedMesh&&o.instanceColor&&o.count>384);
 try{
  stadium.update(camera,'walk');
  const shown=rows.map((mesh,index)=>({mesh,original:originals[index]})).filter(({mesh})=>mesh.visible);
  assert.ok(shown.length>3);
  for(const {original} of shown){assert.equal(original.layers.test(camera.layers),false);assert.ok(original.boundingBox.distanceToPoint(camera.position)>8);}
  assert.ok(originals.some(mesh=>mesh.boundingBox.distanceToPoint(camera.position)<8&&mesh.layers.test(camera.layers)));
  const former=shown.reduce((total,{original})=>total+original.count*triangles(original),0);
  const current=shown.reduce((total,{mesh})=>total+triangles(mesh),0);
  assert.ok(current<former*.38,'most far-seat triangles are omitted at the reveal');
  stadium.update(camera,'orbit',true);
  assert.ok(rows.every(row=>!row.visible));
  assert.ok(originals.every(mesh=>mesh.layers.test(camera.layers)));
 }finally{if(saved===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=saved;}
});

test('the upper mobile aisle keeps visible hardware with the same number of draws',()=>{
 const saved=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,4500);
 camera.position.set(100.438,39.14,-35.175);
 camera.rotation.set(-.288,1.91,0,'YXZ');
 const fittings=stadium.bowl.getObjectByName('Bowl concrete steps and metal fittings');
 const tierParts=fittings.getObjectByName('Visible hardware by seating tier').children;
 const originals=fittings.children.filter(mesh=>mesh.isInstancedMesh);
 const frustum=new THREE.Frustum();
 const drawn=meshes=>meshes.filter(mesh=>mesh.visible&&frustum.intersectsObject(mesh));
 const submitted=meshes=>meshes.reduce((n,mesh)=>n+triangles(mesh)*mesh.count,0);
 try{
  camera.updateMatrixWorld(true);
  frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const coarse=originals.filter(mesh=>(mesh.count<150||frustum.intersectsBox(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(.18)))&&frustum.intersectsObject(mesh));
  stadium.update(camera,'walk');
  const fine=drawn(originals.concat(tierParts));
  assert.equal(fine.length,coarse.length);
  assert.ok(submitted(coarse)-submitted(fine)>20000,'off-screen hardware need not submit its triangles');
  for(const base of originals){
   const parts=tierParts.filter(part=>part.instanceMatrix.array.buffer===base.instanceMatrix.array.buffer);
   if(!parts.length)continue;
   assert.equal(parts.reduce((n,part)=>n+part.count,0),base.count);
   assert.ok(parts.every(part=>part.geometry===base.geometry&&part.material===base.material));
   if(parts.some(part=>part.visible)){
    assert.equal(base.visible,false);
    assert.equal(parts.filter(part=>part.visible).length,1);
    for(const part of parts.filter(part=>!part.visible))assert.equal(frustum.intersectsBox(part.boundingBox.clone().applyMatrix4(part.matrixWorld)),false);
   }
  }
  stadium.update(camera,'orbit',true,true,true,true);
  assert.ok(tierParts.every(part=>!part.visible)&&originals.every(mesh=>mesh.visible),'full-quality orbit and match use the original batches');
 }finally{if(saved===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=saved;}
});

test('far phone roof cushions keep their full rim and restore the close-up mesh',()=>{
 const saved=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,4500);
 camera.position.set(100.438,39.14,-35.175);camera.rotation.set(-.288,1.91,0,'YXZ');
 stadium.update(camera,'orbit',true);
 const full=upper.map(mesh=>mesh.geometry);
 function boundary(geometry){
  const edges=new Set(),index=geometry.index.array;
  for(let i=0;i<index.length;i+=3)for(let k=0;k<3;k++){
   const a=index[i+k],b=index[i+(k+1)%3];
   const key=a<b?a+':'+b:b+':'+a;
   if(!edges.delete(key))edges.add(key);
  }
  return edges;
 }
 try{
  stadium.update(camera,'walk');
  let savedTriangles=0,near=0;
  for(const [i,mesh]of upper.entries()){
   const original=full[i],current=mesh.geometry;
   if(original===current){near++;continue;}
   assert.ok(original.boundingBox.distanceToPoint(camera.position)>65);
   for(const name of ['position','normal','color'])assert.equal(current.attributes[name],original.attributes[name]);
   assert.deepEqual(boundary(current),boundary(original),'cushion rims and sector cuts are unchanged');
   if(mesh.visible)savedTriangles+=(original.index.count-current.index.count)/3;
  }
  assert.ok(near>0&&savedTriangles>9000);
  stadium.update(camera,'walk',true);
  assert.ok(upper.every((mesh,i)=>mesh.geometry===full[i]));
 }finally{if(saved===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=saved;}
});

test('ETFE fragment work stays out of the high roof but keeps every opening in color and shadows',()=>{
 const facade=meshes(stadium.root).find(mesh=>mesh.name.startsWith('ETFE exterior facade'));
 for(const [material,program] of [[facade.material,'standard'],[facade.customDepthMaterial,'depth']]){
  const source=THREE.ShaderLib[program];
  const shader={vertexShader:source.vertexShader,fragmentShader:source.fragmentShader,uniforms:{}};
  material.onBeforeCompile(shader);
  const guards=[...shader.fragmentShader.matchAll(/if\(vPortalPosition\.y>([-\d.]+)&&vPortalPosition\.y<([-\d.]+)\)/g)].map(match=>match.slice(1).map(Number));
  assert.equal(guards.length,2);
  const [[stairMin,stairMax],[roomMin,roomMax]]=guards;
  for(const {run} of accessStairs){
   const slope=(ACCESS_TOP-ACCESS_BASE)/run;
   assert.ok(stairMin<=ACCESS_BASE-.3*slope-.45&&stairMax>=ACCESS_TOP+1.8*slope+4.15);
  }
  for(const room of fitoutVolumes)assert.ok(roomMin<=room.minY&&roomMax>=room.maxY);
  for(const mesh of upper)assert.ok(mesh.geometry.boundingBox.min.y>Math.max(stairMax,roomMax));
  assert.equal((shader.fragmentShader.match(/float along=-dot\(delta/g)||[]).length,accessStairs.length);
  assert.equal((shader.fragmentShader.match(/all\(greaterThan\(vPortalPosition/g)||[]).length,fitoutVolumes.length);
 }
});

test('the ETFE seam and crown falloff share one material across the facade and roof',()=>{
 const facade=meshes(stadium.root).filter(mesh=>mesh.name.startsWith('ETFE exterior facade'));
 assert.ok(facade.length&&upper.length);
 const material=facade[0].material;
 assert.ok([...facade,...upper].every(mesh=>mesh.material===material));
 for(const mesh of [...facade,...upper]){
  const film=mesh.geometry.getAttribute('arenaFoil');
  assert.equal(film.count,mesh.geometry.attributes.position.count);
  assert.ok(film.array.every(value=>Number.isFinite(value)&&value>=0&&value<=1));
 }
 const source=THREE.ShaderLib.standard;
 const shader={vertexShader:source.vertexShader,fragmentShader:source.fragmentShader,uniforms:{}};
 material.onBeforeCompile(shader);
 assert.match(shader.vertexShader,/vArenaFoil=arenaFoil/);
 assert.match(shader.fragmentShader,/vArenaFoil\.x/);
 assert.match(shader.fragmentShader,/vArenaFoil\.y/);
 assert.match(shader.fragmentShader,/totalEmissiveRadiance=vec3\(0\.\)/);
});
test('near the field, lighting banks keep every fixture but only submit the arcs within the view',()=>{
 const saved=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500);
 const banks=meshes(stadium.roof.getObjectByName('Roof floodlights with recessed reflectors'));
 const countLensVertices=banks.reduce((total,part)=>total+part.geometry.attributes.arenaLensFace.array.reduce((sum,hasLens)=>sum+hasLens,0),0);
 assert.equal(countLensVertices,296*6,'every fixture retains its two lens triangles');
 assert.equal(new Set(banks.map(bank=>bank.material)).size,1,'housing and light face use the same render pass');
 try{
  camera.position.set(5,1.7,42);
  camera.lookAt(0,40,-50);
  stadium.update(camera,'walk');
  const drawn=banks.filter(bank=>bank.visible);
  assert.ok(drawn.length>0&&drawn.length<=4);
  assert.ok(drawn.reduce((n,bank)=>n+triangles(bank),0)<6000,'field view skips the offscreen banks');
 }finally{if(saved===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=saved;}
});
test('sector boundaries keep real seating floors and a complete roof around all directions',()=>{
 scene.updateMatrixWorld(true);let floorHits=0,roofHits=0;
 for(const [tierIndex,tier]of stadium.tiers.entries())for(const row of[10,20])for(let sector=0;sector<32;sector++){
  const angle=sector/32*Math.PI*2,p=superpoint(tier.a+row*tier.depth+.35,tier.b+row*tier.depth+.35,angle,3.35),y=tier.y+row*tier.depth*Math.tan(tier.angle*Math.PI/180);
  if(tierIndex===0&&bowlOpening(p.x,p.z,row))continue;
  const hit=new THREE.Raycaster(new THREE.Vector3(p.x,y+.12,p.z),new THREE.Vector3(0,-1,0),0,.3).intersectObject(decks,true)[0];assert.ok(hit,`real floor at tier ${tierIndex}, row ${row}, angle ${angle}`);assert.ok(Math.abs(hit.point.y-y)<1e-4);floorHits++;
 }
 for(let sector=0;sector<32;sector++){
  const angle=sector/32*Math.PI*2,p=superpoint(88,102,angle,2.65),direction=new THREE.Vector3(p.x,48,p.z).normalize();
  assert.ok(new THREE.Raycaster(new THREE.Vector3(0,1.7,0),direction,0,200).intersectObject(stadium.roof,true).length>0,'canopy exists at each sector seam');roofHits++;
 }
 assert.ok(floorHits>170);assert.equal(roofHits,32);
});
test('upper entrance turns on a real tread with the selected aisle clear of seat backs',()=>{
 const route=[upperAislePoint(20),upperAislePoint(21),upperAislePoint(22),upperAisleEntry,upperThresholdFoot];
 const routeFoot=route.slice(1).flatMap((b,index)=>{
  const a=route[index];
  return Array.from({length:9},(_,i)=>({x:a.x+(b.x-a.x)*i/8,y:a.y+(b.y-a.y)*i/8,z:a.z+(b.z-a.z)*i/8}));
 });
 const seats=stadium.seatPositions.filter(s=>s.y>36&&s.y<40&&s.x>98&&s.x<103&&s.z>-39&&s.z<-33);
 assert.ok(seats.length>5,'adjacent seating survives the local correction');
 for(const p of routeFoot){
  for(const s of seats){
   if(Math.abs(s.y-p.y)>.9)continue;
   const c=Math.cos(s.yaw),sn=Math.sin(s.yaw),dx=p.x-s.x,dz=p.z-s.z;
   assert.ok(Math.abs(dx*c-dz*sn)>.37||Math.abs(dx*sn+dz*c)>.38,'a body-width route clears the seat footprint');
  }
 }
 const building=buildWalkBuilding(scene);scene.updateMatrixWorld(true);
 const downward=(root,p,above=.18)=>new THREE.Raycaster(new THREE.Vector3(p.x,p.y+above,p.z),new THREE.Vector3(0,-1,0),0,above+.02).intersectObject(root,true)[0];
 for(const row of [20,21,22]){
  const p=upperAislePoint(row),hit=downward(stadium.bowl,p);
  assert.ok(hit,'has visible stair tread');
  assert.ok(Math.abs(hit.point.y-upperAisleTreadHeight(p.x,p.z,p.y))<.002);
 }
 for(const z of [-36.95,-36.5,-36,-35.53]){
  const p={...upperAisleEntry,z},hit=downward(building.root,p);
  assert.ok(hit&&Math.abs(hit.point.y-p.y)<.002,'the physical connector turn has a visible landing');
 }
 for(let i=0;i<upperTierThreshold.steps;i++){
  const t=upperTierThreshold,x=t.x-(i+.5)*t.depth,y=t.top-(t.top-t.bottom)*(i+1)/t.steps;
  const hit=downward(building.root,{x,y,z:t.z},.06);
  assert.ok(hit&&Math.abs(hit.point.y-y)<.002,`upper connector tread ${i+1} is visibly supported`);
  assert.ok(Math.abs(floorHeight(x,t.z,y+.16,{tiers:stadium.tiers})-hit.point.y)<.002,'the invisible seat deck cannot replace the visible stair tread');
 }
 assert.ok(upperTierThreshold.bottom-upperThresholdLanding.y<=.24,'the bottom riser meets the landing at a normal step height');
 building.root.removeFromParent();
});
test('the real phone follow view submits fewer static-ring triangles without reducing geometry or losing visibility controls',()=>{
 const camera=new THREE.PerspectiveCamera(66,390/844,.1,2500);camera.position.set(0,5.2,8.3);camera.lookAt(0,.92,-3);camera.updateMatrixWorld(true);stadium.update(camera,'walk',false,false,true);scene.updateMatrixWorld(true);
 const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),visible=ringMeshes.filter(o=>frustum.intersectsObject(o)),submitted=visible.reduce((n,o)=>n+triangles(o),0);
 assert.ok(submitted<120000,`static rings submit ${submitted} triangles instead of 261366`);assert.ok(visible.length<40,'partitioning has a bounded extra draw cost');
 stadium.night(true);assert.ok(upper.some(o=>o.material.emissiveIntensity>0));assert.equal(new Set(upper.map(o=>o.material)).size,1,'night materials stay shared across the graduated roof');
 camera.position.set(-82,-1,5);stadium.update(camera,'walk');assert.ok(upper.every(o=>!o.visible),'all roof shell pieces obey enclosed-player hiding');
 camera.position.set(0,8,214);stadium.update(camera,'orbit');assert.ok(upper.every(o=>o.visible),'all roof shell pieces restore outside');
 stadium.roof.visible=false;assert.ok(ringMeshes.filter(o=>upper.includes(o)||meshes(lining).includes(o)||meshes(trusses).includes(o)).every(o=>{for(let p=o;p;p=p.parent)if(p===stadium.roof)return !p.visible;return false;}));stadium.roof.visible=true;stadium.night(false);
});

test('phone stairwell occlusion restores the visible bowl at an opening or immediately on turning toward it',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.1,2500);
 const face=(x,y,z,mode='walk',high=false,playing=false)=>{
  camera.lookAt(x,y,z);stadium.update(camera,mode,high,false,playing);
 };
 try{
  camera.position.set(100,29.8,-1.2);
  face(100,30.1,2);
  assert.equal(stadium.bowl.visible,false);
  assert.equal(stadium.circulation.root.visible,false,'paving and lower access flights are behind the stairwell walls');
  assert.equal(lining.visible,false);
  assert.ok(upper.every(mesh=>!mesh.visible));
  face(101.5,25.3,-13.25);
  assert.equal(stadium.bowl.visible,true,'turning in place restores portal views');
  assert.equal(stadium.circulation.root.visible,true);
  assert.equal(lining.visible,true);
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const visibleRoof=upper.filter(mesh=>frustum.intersectsBox(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(.18)));
  assert.ok(visibleRoof.length>0&&visibleRoof.every(mesh=>mesh.visible),'turning toward the opening restores the roof in view');
  face(100,30.1,2,'walk',true);
  assert.equal(stadium.bowl.visible,true);
  face(100,30.1,2,'orbit');
  assert.equal(stadium.bowl.visible,true);
  face(100,30.1,2,'walk',false,true);
  assert.equal(stadium.bowl.visible,true);
  camera.position.set(106,41.7,-25);face(106,41.7,-37.6);
  assert.equal(stadium.bowl.visible,false,'the first corridor cannot see around the far corner');
  assert.equal(stadium.circulation.root.visible,false);
  camera.position.set(103.3,41.7,-36.5);face(90,38,-36.5);
  assert.equal(stadium.bowl.visible,true,'the open seating entrance is visible before crossing it');
  assert.equal(stadium.circulation.root.visible,false,'the covered upper view skips the ground-floor arcade');
  face(90,38,-32);
  assert.equal(stadium.bowl.visible,true,'a grazing view keeps the padded opening visible');
  face(105,41.7,-36.5);
  assert.equal(stadium.bowl.visible,false,'turning to return hides the exterior again');
  camera.position.set(101,40.2,-36.5);face(0,15,0);
  assert.equal(stadium.bowl.visible,true,'the upper stands panorama remains visible');
 }finally{if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;}
});

test('the open upper threshold keeps the bowl and detail seats while skipping covered exterior work in the inward view',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500),yaw=1.464,pitch=-.11;
 const chairs=stadium.bowl.children.filter(o=>o.isInstancedMesh&&o.instanceColor&&o.count>384);
 const check=(high=false)=>stadium.update(camera,'walk',high);
 try{
  camera.position.set(102.12,41.17,-36.5);camera.rotation.set(pitch,yaw,0,'YXZ');check();
  assert.ok(stadium.groundsBehindUpperBowl&&stadium.bowl.visible&&lining.visible);
  assert.equal(stadium.circulation.root.visible,false);
  const portalDetails=chairs.map(o=>triangles(o));
  assert.ok(chairs.every(o=>triangles(o)===2||o.boundingBox.distanceToPoint(camera.position)<=8),'only neighbouring sectors use extra detail');
  assert.ok(portalDetails.some(count=>count>2),'the seats beside the doorway keep distinct backs and bases');
  assert.ok(stadium.detailSeatCount>0,'near chair shells remain in the view');
  camera.rotation.set(pitch,yaw+.55,0,'YXZ');check();
  assert.ok(!stadium.groundsBehindUpperBowl&&stadium.circulation.root.visible,'turning toward the rim restores the ordinary backdrop in the same update');
  assert.deepEqual(chairs.map(o=>triangles(o)),portalDetails,'pivoting at the stair mouth preserves the seat batch detail');
  assert.ok(stadium.detailSeatCount>0,'near chair shells survive the pivot');
  camera.rotation.set(pitch,yaw,0,'YXZ');check(true);
  assert.ok(!stadium.groundsBehindUpperBowl&&stadium.circulation.root.visible,'high quality retains all scene layers');
  stadium.roof.visible=false;check();
  assert.ok(!stadium.groundsBehindUpperBowl&&stadium.circulation.root.visible,'the user can see through the roof when hidden');
  stadium.roof.visible=true;check();assert.ok(stadium.groundsBehindUpperBowl);
  camera.position.set(100.4,40.6,-35.3);check();
  assert.ok(!stadium.groundsBehindUpperBowl&&stadium.circulation.root.visible,'the normal view resumes on leaving the connector landing');
  assert.ok(chairs.some(o=>triangles(o)>2),'ordinary seat details resume beyond the stairs');
 }finally{
  stadium.roof.visible=true;
  if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;
 }
});
test('the open upper aisle hides the grounds only while the whole phone view faces the bowl',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500);
 const point=upperAislePoint(21);
 camera.position.set(point.x,point.y+1.7,point.z);
 try{
  camera.lookAt(0,15,0);stadium.update(camera,'walk');
  assert.equal(stadium.groundsBehindUpperBowl,true);
  assert.equal(stadium.bowl.visible,true);
  assert.ok(stadium.detailSeatCount>0);
  camera.rotateY(Math.PI);stadium.update(camera,'walk');
  assert.equal(stadium.groundsBehindUpperBowl,false);
  assert.equal(stadium.circulation.root.visible,true);
  camera.lookAt(0,15,0);
  stadium.roof.visible=false;stadium.update(camera,'walk');
  assert.equal(stadium.groundsBehindUpperBowl,false);
 }finally{
  stadium.roof.visible=true;
  if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;
 }
});

test('crossing the upper stairwell doorway never reveals a lower floor opening',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500);
 const face=(x,y,z,yaw)=>{
  camera.position.set(x,y,z);camera.rotation.set(0,yaw,0,'YXZ');stadium.update(camera,'walk');
 };
 try{
  for(const yaw of [0,Math.PI])for(const z of [-13.08,-13.1,-13.25,-13.4,-13.43]){
   face(101.5,41.7,z,yaw);
   assert.equal(stadium.bowl.visible,false,`same-plan lower-floor doors stay hidden at ${z}`);
   assert.equal(stadium.circulation.root.visible,false);
   assert.equal(lining.visible,false);
  }
  face(101.5,25.3,-13.1,0);
  assert.equal(stadium.bowl.visible,false,'the middle front opening faces the enclosed dogleg');
  assert.equal(stadium.circulation.root.visible,false);
  face(101.5,25.3,-10.5,Math.PI/2);
  assert.equal(stadium.bowl.visible,true,'the independent lounge door still opens its view');
  assert.equal(stadium.circulation.root.visible,true);
  face(90,25.3,-30.1,Math.PI/2);
  assert.equal(stadium.bowl.visible,true,'the far gallery mouth still opens onto the seats');
  assert.equal(stadium.circulation.root.visible,true);
  face(103.3,41.7,-36.5,Math.PI/2);
  assert.equal(stadium.bowl.visible,true,'the actual upper seating doorway still opens its view');
  assert.equal(lining.visible,true);
 }finally{if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;}
});
test('phone walking rejects offscreen batch boxes and restores ordinary visibility on turning or changing view',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500);
 const fittings=stadium.bowl.getObjectByName('Bowl concrete steps and metal fittings');
 const tierParts=fittings.getObjectByName('Visible hardware by seating tier').children;
 const batches=[...fittings.children,
  ...stadium.circulation.root.children,...stadium.bowl.children];
 const candidates=batches.filter(o=>o.isInstancedMesh&&o.count>=150);
 const frustum=new THREE.Frustum(),projection=new THREE.Matrix4();
 const visiblePool=new Set();
 try{
  for(const [position,target] of [[[106,41.7,-36.5],[0,10,0]],[[103.3,41.7,-36.5],[90,38,-32]],[[100,29.8,-1.2],[101.5,25.3,-13.25]]]){
   camera.position.fromArray(position);camera.lookAt(...target);stadium.update(camera,'walk');
   frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   assert.equal(stadium.bowl.visible,true,'open or grazing threshold keeps the bowl');
   const hidden=candidates.filter(o=>!o.visible&&frustum.intersectsObject(o));
   for(const mesh of hidden){
    const parts=tierParts.filter(part=>part.instanceMatrix.array.buffer===mesh.instanceMatrix.array.buffer);
    for(const part of (parts.length?parts.filter(part=>!part.visible):[mesh])){
     assert.equal(frustum.intersectsBox(part.boundingBox.clone().applyMatrix4(part.matrixWorld)),false,'even conservative world bounds miss the view');
    }
    visiblePool.add(mesh);
   }
  }
  assert.ok(visiblePool.size>3,'tight bounds reject otherwise accepted spheres');
  camera.rotateY(Math.PI);stadium.update(camera,'walk');
  assert.ok([...visiblePool].some(mesh=>mesh.visible),'rotation in place must update the visible batches');
  stadium.update(camera,'walk',true);
  assert.ok(candidates.every(o=>o.visible),'high quality restores the default bounds');
  stadium.update(camera,'walk');
  globalThis.innerWidth=1280;stadium.update(camera,'walk');
  assert.ok(candidates.every(o=>o.visible),'desktop retains its original batch visibility');
 }finally{if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;}
});

test('mobile roof and seating deck sectors use padded world boxes as well as spheres at the open exit',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500);
 const candidates=ringMeshes.filter(mesh=>!upper.includes(mesh));
 const frustum=new THREE.Frustum(),projection=new THREE.Matrix4();
 let culledTriangles=0;
 try{
  for(const [position,target] of [[[106,41.7,-36.5],[0,10,0]],[[101,40.2,-36.5],[0,15,0]],[[100,29.8,-1.2],[101.5,25.3,-13.25]]]){
   camera.position.fromArray(position);camera.lookAt(...target);stadium.update(camera,'walk');
   assert.equal(stadium.bowl.visible,true);
   frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   for(const mesh of candidates.filter(o=>!o.visible&&frustum.intersectsObject(o))){
    const worldBox=mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(.18);
    assert.equal(frustum.intersectsBox(worldBox),false,'a removed sector misses the full viewport');
    culledTriangles+=triangles(mesh);
   }
  }
  assert.ok(culledTriangles>10000,`only ${culledTriangles} offscreen triangles avoided`);
  stadium.update(camera,'orbit');
  assert.ok(candidates.every(mesh=>mesh.visible),'the normal wide view restores the sector flags');
 }finally{if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;}
});

test('the mobile upper view skips shell triangles beyond the viewport and restores them on rotation',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500);
 const shell=meshes(stadium.root).filter(mesh=>mesh.name.startsWith('ETFE '));
 const frustum=new THREE.Frustum(),projection=new THREE.Matrix4();
 const rejected=[];
 try{
  camera.position.set(103.8,41.7,-36.4);
  camera.rotation.set(0,14,0,'YXZ');
  stadium.update(camera,'walk');
  assert.ok(stadium.bowl.visible&&lining.visible,'the upper opening retains the bowl and its roof');
  frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const mesh of shell){
   if(mesh.visible||!frustum.intersectsObject(mesh))continue;
   const bounds=mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(.18);
   assert.equal(frustum.intersectsBox(bounds),false,'a rejected sphere has no triangles inside the view');
   rejected.push(mesh);
  }
  assert.ok(rejected.reduce((count,mesh)=>count+triangles(mesh),0)>10000);
  for(let turn=1;turn<24&&rejected.every(mesh=>!mesh.visible);turn++){
   camera.rotation.y=14+turn*Math.PI/12;
   stadium.update(camera,'walk');
  }
  assert.ok(rejected.some(mesh=>mesh.visible),'yaw alone restores a newly visible shell sector');
  stadium.update(camera,'walk',true);
  assert.ok(shell.every(mesh=>mesh.visible),'the ordinary high-quality state restores every upper shell sector');
 }finally{if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;}
});

test('phone stairwell matrix traversal skips the obscured roof and seats and resumes through an opening',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500);
 const seatProbe=new THREE.Object3D(),roofProbe=new THREE.Object3D();
 stadium.bowl.add(seatProbe);stadium.roof.add(roofProbe);
 const originalBall=stadium.matchBall.position.clone();
 const face=(position,target,playing=false)=>{
  camera.position.fromArray(position);camera.lookAt(...target);stadium.update(camera,'walk',false,false,playing);
  scene.updateMatrixWorld(true);
 };
 try{
  seatProbe.position.x=2;roofProbe.position.z=3;
  face([100,29.8,-1.2],[100,30.1,2]);
  assert.equal(stadium.bowl.visible,false);
  assert.equal(seatProbe.matrixWorld.elements[12],0);
  assert.equal(roofProbe.matrixWorld.elements[14],0);
  face([100,29.8,-1.2],[101.5,25.3,-13.25]);
  assert.equal(stadium.bowl.visible,true);
  assert.equal(seatProbe.matrixWorld.elements[12],2);
  assert.equal(roofProbe.matrixWorld.elements[14],3);
  face([106,41.7,-25],[106,41.7,-37.6]);
  assert.equal(stadium.bowl.visible,false);
  stadium.matchBall.position.x+=6;
  face([106,41.7,-25],[106,41.7,-37.6],true);
  assert.equal(stadium.matchBall.matrixWorld.elements[12],originalBall.x+6,'match ball resumes on the first match frame');
 }finally{
  seatProbe.removeFromParent();roofProbe.removeFromParent();stadium.matchBall.position.copy(originalBall);
  if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;
 }
});

test('lower reception skips bowl transforms and the visitor stairs restore the scene with bounded distant seats',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=1023;
 const camera=new THREE.PerspectiveCamera(66,1023/871,.06,4500),probe=new THREE.Object3D();
 const chairs=stadium.bowl.children.filter(o=>o.isInstancedMesh&&o.instanceColor&&o.count>384);
 stadium.bowl.add(probe);
 const face=(position,target)=>{camera.position.fromArray(position);camera.lookAt(...target);stadium.update(camera,'walk');scene.updateMatrixWorld(true);};
 try{
  probe.position.x=3;
  face([6,-1.2,113],[67,-.7,105]);
  assert.equal(stadium.bowl.visible,false);
  assert.equal(probe.matrixWorld.elements[12],0,'occluded bowl does no transform work');
  const roofFlags=upper.map(mesh=>mesh.visible);
  face([6,-1.2,113],[0,2,144]);
  assert.notDeepEqual(upper.map(mesh=>mesh.visible),roofFlags,'lower shell culling follows a stationary turn');
  face([22,-1.2,81],[22,-1.2,65]);
  assert.ok(stadium.bowl.visible&&probe.matrixWorld.elements[12]===3);
  assert.ok(chairs.every(o=>triangles(o)===2),'the covered aperture uses inexpensive distant seats');
  for(const [z,y] of [[65,-.7],[63,.2],[61,.87],[57,1.7]])for(const dx of [-12,12]){
   face([22,y,z],[22+dx,4,13]);
   assert.ok(stadium.bowl.visible,'both sides of the exposed stairs keep the full bowl rendered');
   assert.ok(chairs.every(o=>triangles(o)===2));
  }
  face([22,1.7,52],[22,4,13]);
  assert.ok(chairs.some(o=>triangles(o)>2),'regular seat quality resumes past the apron');
 }finally{probe.removeFromParent();if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;}
});

test('bowl fittings retain every box and cull the opposite stand from match cameras',()=>{
 const fittings=stadium.bowl.getObjectByName('Bowl concrete steps and metal fittings').children.filter(part=>part.isMesh);
 assert.ok(fittings.every(o=>o.isInstancedMesh&&o.castShadow&&o.receiveShadow));
 assert.ok(fittings.length<=26);
 const all=fittings.reduce((n,o)=>n+o.count,0);
 assert.ok(all>9000);
 scene.updateMatrixWorld(true);
 for(const [x,z,aspect] of [[20,15,16/9],[-22,-18,16/9],[8,30,390/844]]){
  const camera=new THREE.PerspectiveCamera(66,aspect,.1,2500);
  camera.position.set(x,10,z);camera.lookAt(0,1,0);camera.updateMatrixWorld(true);
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const submitted=fittings.filter(o=>frustum.intersectsObject(o)).reduce((n,o)=>n+o.count,0);
  assert.ok(submitted>0&&submitted<all*.8,`${submitted}/${all} boxes from ${x}, ${z}`);
 }
});
test('static splitting preserves world area, transforms, UV channels and shadow flags and rejects dynamic instances',()=>{
 const parent=new THREE.Group(),geometry=new THREE.TorusGeometry(90,2,6,80).rotateX(Math.PI/2);geometry.setAttribute('uv1',geometry.attributes.uv.clone());const source=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial());source.position.set(3,7,-4);source.scale.set(1.2,1,1.3);source.castShadow=source.receiveShadow=true;source.customDepthMaterial=new THREE.MeshDepthMaterial();parent.add(source);parent.updateMatrixWorld(true);
 const area=root=>{let area=0;for(const mesh of meshes(root)){const p=mesh.geometry.attributes.position,index=mesh.geometry.index;for(let i=0;i<(index?.count??p.count);i+=3){const v=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(p,index?index.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld));area+=v[1].sub(v[0]).cross(v[2].sub(v[0])).length()/2;}}return area;};
 const before=area(parent),part=partitionStaticMesh(source);parent.updateMatrixWorld(true);assert.ok(Math.abs(area(parent)-before)<1e-4);assert.ok(meshes(part).every(o=>o.geometry.attributes.uv1.count===o.geometry.attributes.position.count&&o.castShadow&&o.receiveShadow&&o.customDepthMaterial===source.customDepthMaterial));
 const inst=new THREE.InstancedMesh(new THREE.BoxGeometry(),source.material,2);parent.add(inst);assert.equal(partitionStaticMesh(inst),null);
 freezeArchitecture(stadium.root,[stadium.matchBall]);const matrix=ringMeshes[0].matrixWorld.clone(),ball=stadium.matchBall.position.x;stadium.matchBall.position.x+=2;scene.updateMatrixWorld(true);assert.ok(ringMeshes.every(o=>o.matrixWorldAutoUpdate===false));assert.ok(ringMeshes[0].matrixWorld.equals(matrix));assert.equal(stadium.matchBall.matrixWorld.elements[12],ball+2,'the active ball still updates its world transform');
});
test('filled matches skip seat geometry hidden by spectators and restore all seats for training and exploration',()=>{
 const camera=new THREE.PerspectiveCamera();camera.position.set(0,5.2,8.3);
 const seats=stadium.bowl.children.filter(o=>o.isInstancedMesh&&o.instanceColor&&o.count>384);
 const count=()=>seats.reduce((n,o)=>n+o.count,0);
 const audience=createCrowdLayout(stadium.seatPositions).count;
 stadium.update(camera,'walk',false,false,true,true);
 assert.equal(count(),stadium.seatCount-audience);
 stadium.update(camera,'walk',false,false,true,false);
 assert.equal(count(),stadium.seatCount);
 stadium.update(camera,'walk',true,false,true,true);
 assert.equal(count(),stadium.seatCount);
 stadium.update(camera,'walk',false,false,true,true);
 stadium.update(camera,'walk',false,false,false);
 assert.equal(count(),stadium.seatCount);
});
test('walking sector detail stays exact on distance boundaries and avoids rechecking between them',()=>{
 const width=globalThis.innerWidth;globalThis.innerWidth=390;
 const camera=new THREE.PerspectiveCamera(66,390/844,.06,2500),sorted=[];
 const nearby=stadium.bowl.children.filter(o=>o.isInstancedMesh&&o.instanceColor&&o.count>384);
 const position=camera.position,originalDistance=position.distanceTo;let checks=0;
 position.distanceTo=function(v){if(nearby.some(o=>o.boundingSphere.center===v))checks++;return originalDistance.call(this,v);};
 try{
  const triangleCount=(position,mesh)=>{
   if(inUpperSeatReveal(position))return mesh.boundingBox.distanceToPoint(position)<=8?4:2;
   const d=originalDistance.call(position,mesh.boundingSphere.center);
   return d>100?2:d>32?4:12;
  };
  for(let i=0;i<201;i++){
   camera.position.set(106-i*.10,40-i*.022,-36.5+i*.016);camera.lookAt(0,10,0);stadium.update(camera,'walk');
   assert.equal(stadium.bowl.visible,true);
   for(const mesh of nearby)assert.equal(triangles(mesh),triangleCount(camera.position,mesh));
   sorted.push(checks);
  }
  assert.ok(checks<nearby.length*80,`small movements scanned ${checks} sector distances`);
  assert.ok(sorted.some((value,i)=>i>0&&value>sorted[i-1]),'crossings trigger a fresh check');
 }finally{if(width===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=width;}
});
