import {buildBucketSeat} from './facility-equipment.js';
import {drawPitchArtwork,drawApronArtwork} from './pitch-artwork.js';
import {buildDugoutShelter,buildPitchsideDetails} from './pitchside-details.js';
import {createGoalNetMaterial,goalFeedbackController} from './goal-feedback.js';
import {buildGoalNetGeometry} from './goal-net.js';
import {fitoutShaderCuts,fitoutVolumes} from './room-volumes.js';
import {surfaceMaps} from './visual-assets.js';
import {buildNearSeatDetails,foldedSeatGeometry,seatShellGeometry,midDistanceSeatGeometry,shadeSeatShell} from './near-seat-details.js';
import {buildBowlLighting} from './stadium-lighting.js';
import {positionStateChanged} from './position-state.js';
import {THREE,TAU,v,mat,mesh,box,beam,sign,cylinder,canvasTexture,textTexture,superpoint,supernormal,ringGeometry,curveLine,mergeGeometry,compactGroup,Batches,addCrest,getCrestImage,seeded} from './kit.js';
import {bowlIsVisible,buildStairwellOcclusion,buildUpperRevealView,buildVisitorBowlView,buildWalkFrustum,buildStaticBatchCulling,suspendMatrixTraversal} from './scene-budget.js';
import {enclosedPlayerPosition} from './player-area-layout.js';
import {buildCirculation} from './circulation.js';
import {accessStairs,ACCESS_BASE,ACCESS_TOP} from './access-layout.js';
import {visitorPassage,bowlOpening} from './tour-route.js';
import {tierEntryOpening,inCoreShaft,seatingTiers,upperAisleIndex,upperAislePoint,upperAisleSeatClearance,upperTierThreshold,upperThresholdLanding,inUpperSeatReveal} from './building-layout.js';
import {buildPitchSurface} from './pitch-surface.js';
import {buildArenaScreens} from './arena-screens.js';
import {finishedBox} from './finishes.js';
import {partitionGeometry,partitionStaticMesh,facadeSectorVisible} from './spatial-batches.js';
import {shellProfileSampler,installEtfeSurface,seatingDetailLimits,buildRoofLining} from './venue-models.js';
import {buildMatchBall} from './football-ball.js';
import {seatHasSupporter} from './crowd-layout.js';
import {buildArenaSeatMosaic} from './seat-mosaic.js';
import {partitionBowlHardware} from './stadium-hardware.js';
import {distantRoofCushions} from './roof-cushions.js';
import {buildDistantSeatRows} from './distant-seat-rows.js';

function buildRoofFloodlightBanks(parent,locations,faceColor){
 const root=new THREE.Group();root.name='Roof floodlights with recessed reflectors';parent.add(root);
 const metal=mat(0xffffff,{vertexColors:true,metalness:.53,roughness:.48});
 // Use one material for framing and lenses. The lights' white faces keep
 // their original colour after tone mapping without another draw per arc.
 metal.onBeforeCompile=shader=>{
  shader.uniforms.arenaLensColor={value:faceColor};
  shader.vertexShader='attribute float arenaLensFace;varying float vArenaLensFace;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvArenaLensFace=arenaLensFace;');
  shader.fragmentShader='uniform vec3 arenaLensColor;varying float vArenaLensFace;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>','#include <tonemapping_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,arenaLensColor,vArenaLensFace);');
 };
 metal.customProgramCacheKey=()=> 'arena-floodlight-lens-v1';
 function tint(geometry,hex){
  const color=new THREE.Color(hex),values=new Float32Array(geometry.attributes.position.count*3);
  for(let i=0;i<values.length;i+=3)color.toArray(values,i);
  geometry.setAttribute('color',new THREE.BufferAttribute(values,3));return geometry;
 }
 const lens=new THREE.PlaneGeometry(.49,.31).rotateX(Math.PI/2).translate(0,-.162,0);
 lens.setAttribute('arenaLensFace',new THREE.Float32BufferAttribute([1,1,1,1],1));
 const shellParts=[
  tint(new THREE.BoxGeometry(.66,.28,.48),0x485459),
  tint(new THREE.PlaneGeometry(.60,.42).rotateX(Math.PI/2).translate(0,-.147,0),0xb9c7ca),
  lens
 ];
 const bracket=tint(new THREE.BoxGeometry(.035,.26,.035),0xb9c2c5);
 const sectors=Array.from({length:8},()=>[]);
 const transform=new THREE.Object3D();
 for(const p of locations){
  const sector=sectors[Math.floor((Math.atan2(p.z,p.x)+Math.PI)/TAU*8)%8];
  transform.position.set(p.x,p.y,p.z);transform.rotation.set(.64,p.yaw,0,'YXZ');transform.updateMatrix();
  for(const geometry of shellParts)sector.push(geometry.clone().applyMatrix4(transform.matrix));
  transform.rotation.set(0,p.yaw,0,'YXZ');
  for(const side of [-1,1]){
   transform.position.set(p.x+Math.cos(p.yaw)*side*.33,p.y+.18,p.z-Math.sin(p.yaw)*side*.33);
   transform.updateMatrix();
   sector.push(bracket.clone().applyMatrix4(transform.matrix));
  }
 }
 for(const [index,sector] of sectors.entries()){
  if(!sector.length)continue;
  const bank=mesh(mergeGeometry(sector),metal,root);
  bank.name='Floodlight bank · sector '+index;
 }
 return root;
}

// One inward-facing halo per bank. Depth testing keeps beams and scoreboards
// in front of the lights and the back of the roof dark from outside.
function buildLensGlow(parent,fixtures){
 const texture=canvasTexture(128,64,c=>{
  c.save();c.scale(2,1);
  const gradient=c.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'#ffffffce');
  gradient.addColorStop(.14,'#d1eaff80');
  gradient.addColorStop(.36,'#b7dbff34');
  gradient.addColorStop(.68,'#9ed0ff0e');
  gradient.addColorStop(1,'#b7dfff00');
  c.fillStyle=gradient;c.fillRect(0,0,64,64);
  c.restore();
 });
 const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,
  blending:THREE.AdditiveBlending,toneMapped:false,opacity:.82});
 const banks=[];
 for(let start=0;start<fixtures.length;){
  const first=fixtures[start];
  let end=start+1;
  while(end<fixtures.length&&fixtures[end].yaw===first.yaw)end++;
  const last=fixtures[end-1];
  const glow=new THREE.PlaneGeometry(7.8,5.2);
  glow.rotateX(2.21);
  glow.rotateY(first.yaw);
  glow.translate((first.x+last.x)/2-.29*Math.sin(first.yaw),first.y-.39,(first.z+last.z)/2-.29*Math.cos(first.yaw));
  banks.push(glow);
  start=end;
 }
 const glow=mesh(mergeGeometry(banks),material,parent);
 glow.name='Roof luminaire diffusion';
 glow.visible=false;
 return glow;
}

function buildTierFascia(innerA,innerB,top,atFieldLevel){
 // Distances in metres from the original fascia. The fold at the bottom
 // catches less light underneath the overhang; block signs sit on its face.
 const section=[
  [.09,0,0xa3aead],[-.02,-.025,0xbbc2bc],[-.02,-.065,0x843044],
  [0,-.10,0xd42a48],[0,-.79,0xb1233d],[.055,-.84,0x4f1829],
  [.055,-1,0x5f2532]
 ].map(([offset,y,tone])=>({offset,y,color:new THREE.Color(tone)}));
 const position=[],colors=[],index=[],segments=192;
 for(let j=0;j<=segments;j++){
  const angle=j/segments*TAU;
  for(const band of section){
   const point=superpoint(innerA+band.offset,innerB+band.offset,angle,3.35);
   position.push(point.x,top+band.y,point.z);
   colors.push(band.color.r,band.color.g,band.color.b);
  }
  if(!j)continue;
  if(atFieldLevel){
   const start=superpoint(innerA,innerB,(j-1)/segments*TAU,3.35);
   const end=superpoint(innerA,innerB,angle,3.35);
   if(bowlOpening(start.x,start.z,0)||bowlOpening(end.x,end.z,0))continue;
  }
  const left=(j-1)*section.length,right=j*section.length;
  for(let k=0;k<section.length-1;k++)index.push(left+k,right+k,left+k+1,right+k,right+k+1,left+k+1);
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.setIndex(index);
 geometry.computeVertexNormals();
 return geometry;
}

// The six vertices of each row quad are emitted in the same order by the
// complete and portal-cut rings. Bake the darkening under the following row
// once, including on phones where the stadium uses no shadow maps.
function shadeDeckQuad(geometry,pattern){
 const count=geometry.attributes.position.count,colors=new Float32Array(count*3);
 for(let i=0;i<count;i++)colors.fill(pattern[i%6],i*3,i*3+3);
 geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
 return geometry;
}

export function buildStadium(scene){
 const root=new THREE.Group();root.name='Allianz Arena | metres';scene.add(root);
 const roof=new THREE.Group();roof.name='Roof and trusses';root.add(roof);
 const bowl=new THREE.Group();bowl.name='Interior bowl hidden by opaque exterior';root.add(bowl);const roofDetails=new THREE.Group();roof.add(roofDetails);const structural=new THREE.Group();structural.name='Bowl concrete steps and metal fittings';bowl.add(structural);const batch=new Batches(structural);
 const concrete=mat(0x8c9193,{side:THREE.DoubleSide,...surfaceMaps('concrete',{channel:1,repeat:[.3,.3],strength:.16})}),darkConcrete=mat(0x454d52),steel=mat(0xb9c2c5,{metalness:.55,roughness:.42}),red=mat(0xc71936,{side:THREE.DoubleSide}),white=mat(0xf2f1ed),dark=mat(0x1b252e);
 const floodlightFaces=new THREE.Color(0xb9c6cb);
 // The cross-section follows the rolled ETFE shell, from its lower lip to the roof opening.
 const cross=[[.885,5.8],[.948,10.2],[.985,18.5],[1,27],[.99,35.5],[.947,42.6],[.874,48.7],[.779,51.4],[.686,50.3],[.589,47.8]];
 const arc=[];let distance=0,previous=superpoint(113.5,129,0,2.65);arc.push({t:0,d:0});
 for(let i=1;i<=2048;i++){const t=i/2048*TAU,p=superpoint(113.5,129,t,2.65);distance+=p.distanceTo(previous);arc.push({t,d:distance});previous=p;}
 const theta=(u)=>{let d=((u%1+1)%1)*distance,lo=0,hi=arc.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(arc[m].d<d)lo=m;else hi=m;}return THREE.MathUtils.lerp(arc[lo].t,arc[hi].t,(d-arc[lo].d)/(arc[hi].d-arc[lo].d));};
 const shellProfile=shellProfileSampler(cross);
 function surface(u,w){const {r,y}=shellProfile(w),p=superpoint(113.5*r,129*r,theta(u),2.65);p.y=y;return p;}
 const shellMaterial=mat(0xe5e8e4,{roughness:.61,metalness:0,side:THREE.DoubleSide,vertexColors:true,envMapIntensity:.38});
 // Clip the entire inflated panel surface at the stair portals, including its
 // corners and shadow pass. Dropping panel centres leaves diamond-shaped obstructions.
 const portalCuts=accessStairs.map((s,i)=>`{vec2 delta=vPortalPosition.xz-vec2(${s.x.toFixed(5)},${s.z.toFixed(5)});float along=-dot(delta,vec2(${s.nx.toFixed(6)},${s.nz.toFixed(6)}));float side=dot(delta,vec2(${s.nz.toFixed(6)},${(-s.nx).toFixed(6)}));float floorY=${ACCESS_BASE.toFixed(3)}+along*${((ACCESS_TOP-ACCESS_BASE)/s.run).toFixed(6)};if(abs(side)<${(s.width/2+.34).toFixed(3)}&&along>-.3&&along<${(s.run+1.8).toFixed(3)}&&vPortalPosition.y>floorY-.45&&vPortalPosition.y<floorY+4.15)discard;}`).join('\n');
 const steepest=Math.max(...accessStairs.map(stair=>(ACCESS_TOP-ACCESS_BASE)/stair.run));
 // Widen the Y limits to whole metres, leaving the exact cuts unchanged.
 // Roof pixels above all openings skip the individual stair and room tests.
 const cutInHeight=(cuts,min,max)=>`if(vPortalPosition.y>${Math.floor(min).toFixed(1)}&&vPortalPosition.y<${Math.ceil(max).toFixed(1)}){\n${cuts}\n}`;
 const shellCuts=[
  cutInHeight(portalCuts,ACCESS_BASE-.3*steepest-.45,ACCESS_TOP+1.8*steepest+4.15),
  cutInHeight(fitoutShaderCuts,Math.min(...fitoutVolumes.map(room=>room.minY)),Math.max(...fitoutVolumes.map(room=>room.maxY)))
 ].join('\n');
 function cutPortals(material){
  material.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec3 vPortalPosition;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvPortalPosition=(modelMatrix*vec4(transformed,1.0)).xyz;');
   shader.fragmentShader='varying vec3 vPortalPosition;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+shellCuts);
   if(material.isMeshStandardMaterial)shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)\ntotalEmissiveRadiance*=pow(clamp(vColor.rgb,vec3(0.),vec3(1.)),vec3(2.2));\n#endif');
  };
  material.customProgramCacheKey=()=> 'arena-stair-portals-fitout-v4';
  return material;
 }
 installEtfeSurface(cutPortals(shellMaterial));const shellDepth=cutPortals(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}));
 const buffers=Array.from({length:3},()=>({p:[],c:[],foil:[],i:[]}));let panelCount=0;
 const rand=seeded(370);const samples=16,rings=3;
 for(let row=0;row<24;row++)for(let col=0;col<116;col++){
  const u=(col+.5+(row%2)*.5)/116,w=(row+.5)/24,section=row>=18?1:row>=12?2:0,b=buffers[section],start=b.p.length/3,center=surface(u,w);
  const du=surface(u+.0002,w).sub(center),dv=surface(u,w+.0002).sub(center);let normal=new THREE.Vector3().crossVectors(dv,du).normalize();
  if(normal.dot(v(center.x/113.5,w>.5?2:0,center.z/129))<0)normal.negate();
  const shade=.94+rand()*.06;
  const put=(p,r,profile)=>{
   const tone=shade*(1.012-.106*r*r);
   b.p.push(p.x,p.y,p.z);b.c.push(tone,tone,tone);b.foil.push(r,THREE.MathUtils.clamp(profile,0,1));
  };
  put(center.clone().addScaledVector(normal,.32),0,w);
  for(let rr=1;rr<=rings;rr++)for(let k=0;k<samples;k++){
   const edge=k/4,side=Math.floor(edge),t=edge-side;const vertices=[[0,-1],[1,0],[0,1],[-1,0]];const a=vertices[side],c=vertices[(side+1)%4],r=rr/rings;
   const dx=THREE.MathUtils.lerp(a[0],c[0],t)*.5/116*r*.996,dy=THREE.MathUtils.lerp(a[1],c[1],t)/24*r*.996;
   const p=surface(u+dx,w+dy).addScaledVector(normal,.32*(1-r*r));put(p,r,w+dy);
  }
  for(let k=0;k<samples;k++)b.i.push(start,start+1+(k+1)%samples,start+1+k);
  for(let rr=1;rr<rings;rr++)for(let k=0;k<samples;k++){const a=start+1+(rr-1)*samples+k,c=start+1+(rr-1)*samples+(k+1)%samples,d=start+1+rr*samples+k,e=start+1+rr*samples+(k+1)%samples;b.i.push(a,c,d,c,e,d);}
  panelCount++;
 }
 const shellMeshes=[],roofDetail=new Map();
 buffers.forEach((b,i)=>{
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(b.c,3));
  g.setAttribute('arenaFoil',new THREE.Float32BufferAttribute(b.foil,2));g.setIndex(b.i);g.computeVertexNormals();
  for(const part of partitionGeometry(g,16,i!==0)){
   const o=mesh(part.geometry,shellMaterial,i?roof:root);
   o.name=(i?'ETFE upper roof section '+i:'ETFE exterior facade')+' · sector '+part.sector;
   o.customDepthMaterial=shellDepth;o.castShadow=true;o.userData.shellSection=i?1:0;
   o.userData.sectorCenter=part.geometry.boundingSphere.center.clone();shellMeshes.push(o);
   if(i)roofDetail.set(o,{near:part.geometry,far:distantRoofCushions(part.geometry,part.sourceIndices,samples,rings)});
  }
  g.dispose();
 });
 // The pedestrian level stays present when the outer bowl is culled indoors.
 const circulation=buildCirculation(scene);
 const roofSurface=buildRoofLining(roof,surface);
 const roofLining=partitionStaticMesh(roofSurface)??roofSurface;
 // A three-tier bowl. Angles follow the published 24 / 30 / 34 degree sections.
 const tiers=seatingTiers;
 const rowGeometries=[];const seats=[];const aisleRails=new THREE.Group();aisleRails.name='Continuous stair handrails beside clear walking aisles';bowl.add(aisleRails);const closeLabels=new THREE.Group();bowl.add(closeLabels);
 const treadTones=[.98,.73,.73,.98,.98,.73],riserTones=[.75,.75,.54,.75,.54,.54];
 const seatColor=buildArenaSeatMosaic(getCrestImage());
 const fasciaMaterial=mat(0xffffff,{side:THREE.DoubleSide,vertexColors:true,roughness:.70});
 function openTunnelRing(a,b,aa,bb,y,row){const limit=Math.asin((2.6/b)**(3.35/2)),ts=Array.from({length:385},(_,i)=>i/384*TAU);ts.push(Math.PI-limit,Math.PI+limit);if(row<8)for(const x of[visitorPassage.x-visitorPassage.width/2-.35,visitorPassage.x+visitorPassage.width/2+.35])ts.push(Math.acos(Math.sign(x)*Math.abs(x/a)**(3.35/2)));ts.sort((a,b)=>a-b);const ps=[];for(let i=0;i<ts.length-1;i++){const t=ts[i],u=ts[i+1],mid=superpoint(a,b,(t+u)/2,3.35);if(bowlOpening(mid.x,mid.z,row))continue;const pts=[superpoint(a,b,t,3.35),superpoint(aa,bb,t,3.35),superpoint(aa,bb,u,3.35),superpoint(a,b,u,3.35)];for(const k of[0,2,1,0,3,2])ps.push(pts[k].x,y,pts[k].z);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(ps,3));g.computeVertexNormals();return g;}
 tiers.forEach((tier,ti)=>{
  const rise=tier.depth*Math.tan(tier.angle*Math.PI/180);
  for(let r=0;r<tier.rows;r++){
   const a=tier.a+r*tier.depth,b=tier.b+r*tier.depth,y=tier.y+r*rise;
   const tread=ti===0&&r<17?openTunnelRing(a-.1,b-.1,a+tier.depth+.02,b+tier.depth+.02,y,r):ringGeometry(a-.1,b-.1,a+tier.depth+.02,b+tier.depth+.02,y,3.35,192);
   rowGeometries.push(shadeDeckQuad(tread,treadTones));
   // A low vertical riser creates readable horizontal shadow lines.
   const positions=[];for(let j=0;j<192;j++){const t=j/192*TAU,u=(j+1)/192*TAU,p=superpoint(a,b,t,3.35),q=superpoint(a,b,u,3.35);if(ti===0&&(bowlOpening(p.x,p.z,r)||bowlOpening(q.x,q.z,r)))continue;positions.push(p.x,y,p.z,q.x,y,q.z,p.x,y-rise,p.z,q.x,y,q.z,q.x,y-rise,q.z,p.x,y-rise,p.z);}const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));rg.computeVertexNormals();rowGeometries.push(shadeDeckQuad(rg,riserTones));
   let last=superpoint(a+.3,b+.3,0,3.35),length=0;const path=[{p:last,t:0,d:0}];for(let j=1;j<=768;j++){const t=j/768*TAU,p=superpoint(a+.3,b+.3,t,3.35);length+=p.distanceTo(last);path.push({p,t,d:length});last=p;}
   const count=Math.floor(length/.5);let idx=0;for(let j=0;j<count;j++){
    const d=j/count*length;while(idx<path.length-2&&path[idx+1].d<d)idx++;const f=(d-path[idx].d)/(path[idx+1].d-path[idx].d),t=THREE.MathUtils.lerp(path[idx].t,path[idx+1].t,f);const p=path[idx].p.clone().lerp(path[idx+1].p,f);const block=(j/count*48)%1;
    if(block<.055||block>.945)continue;
    // Keep the player entrance open through the lowest western rows.
    if(ti===0&&bowlOpening(p.x,p.z,r)||tierEntryOpening(p.x,p.z,ti,r)||ti===2&&(inCoreShaft(p.x,p.z,.5)||upperAisleSeatClearance(p.x,p.z,r)))continue;
    const n=supernormal(a,b,t,3.35),color=seatColor(p.x,y+.19,p.z,ti,r,tier.rows);
    seats.push({x:p.x,y:y+.19,z:p.z,yaw:Math.atan2(n.x,n.z),color,sector:Math.min(23,Math.floor(j/count*24))});
   }
  }
  // Continuous red fascias, handrails, glass balustrades and section identifiers.
  const innerA=tier.a-.2,innerB=tier.b-.2,fasciaY=tier.y-.4;
  const fascia=buildTierFascia(innerA,innerB,fasciaY,ti===0);
  mesh(fascia,fasciaMaterial,bowl).name='Profiled tier front '+(ti+1);
  let pts=[];for(let j=0;j<=512;j++){const p=superpoint(innerA,innerB,j/512*TAU,3.35);p.y=tier.y+.95;if(ti===0&&bowlOpening(p.x,p.z,0)){if(pts.length>1)curveLine(bowl,pts,0xbec9cd,.8);pts=[];}else pts.push(p);}if(pts.length>1)curveLine(bowl,pts,0xbec9cd,.8);
  for(let j=0;j<48;j++){const t=(j+.5)/48*TAU,p=superpoint(innerA,innerB,t,3.35),n=supernormal(innerA,innerB,t,3.35),yaw=Math.atan2(n.x,n.z);if(ti===0&&bowlOpening(p.x,p.z,0))continue;batch.add(.04,1,.04,p.x,tier.y+.45,p.z,steel);const lab=sign(closeLabels,String(100+ti*100+j+1),1.8,.58,p.x-n.x*.06,tier.y-.66,p.z-n.z*.06,{w:128,h:64,font:38,fg:'#ffffff',bg:'#b51632'});lab.rotation.y=yaw+Math.PI;}
  // Radial stair aisles with intermediate handrail posts.
  for(let j=0;j<48;j++){
   const upperEntrance=ti===2&&j===upperAisleIndex;
   const previous=[null,null];for(let r=0;r<tier.rows;r++){
    if(upperEntrance&&r>22)break;
    const t=j/48*TAU,p=upperEntrance?upperAislePoint(r):superpoint(tier.a+r*tier.depth+.25,tier.b+r*tier.depth+.25,t,3.35),n=supernormal(tier.a,tier.b,t,3.35),yaw=Math.atan2(n.x,n.z),y=tier.y+r*rise;
    if(ti===0&&bowlOpening(p.x,p.z,r)){previous.fill(null);continue;}
    batch.add(1.05,.08,tier.depth+.1,p.x,y+.045,p.z,concrete,yaw);
    // Wide anti-slip stair nosing also reads as a tread edge at night.
    const edge=tier.depth/2-.052;
    batch.add(.96,.012,.076,p.x-n.x*edge,y+.093,p.z-n.z*edge,steel,yaw);
    if(r%4===0||r===(upperEntrance?22:tier.rows-1))for(let side=0;side<2;side++){
     const offset=side?.43:-.43,x=p.x+n.z*offset,z=p.z-n.x*offset,point=v(x,y+.96,z);batch.add(.028,.90,.028,x,y+.48,z,steel);if(previous[side])beam(aisleRails,previous[side],point,.025,steel,6);previous[side]=point;
    }
   }
  }
 });
 const deckConcrete=concrete.clone();deckConcrete.vertexColors=true;
 const steps=mesh(mergeGeometry(rowGeometries),deckConcrete,bowl);steps.name='Seating decks and risers';steps.castShadow=true;
 const decks=partitionStaticMesh(steps);compactGroup(aisleRails);for(const part of [...aisleRails.children])if(part.isMesh)partitionStaticMesh(part);
 const seatGeom=shadeSeatShell(seatShellGeometry(2)),compactSeat=shadeSeatShell(foldedSeatGeometry());
 const coarseSeat=shadeSeatShell(midDistanceSeatGeometry());
 const farSeat=shadeSeatShell(new THREE.PlaneGeometry(.435,.77).rotateX(-.35).translate(0,.43,.12));
 const seatMat=mat(0xffffff,{vertexColors:true,roughness:.53,metalness:.04,side:THREE.DoubleSide});
 const dummy=new THREE.Object3D(),seatInstances=[];
 const distantRows=buildDistantSeatRows(bowl,seats);
 const emptyBySector=Array.from({length:24},()=>[]),filledBySector=Array.from({length:24},()=>[]);
 seats.forEach((seat,index)=>(seatHasSupporter(index)?filledBySector:emptyBySector)[seat.sector].push(seat));
 for(let sector=0;sector<24;sector++){
  const empty=emptyBySector[sector],list=empty.concat(filledBySector[sector]),inst=new THREE.InstancedMesh(seatGeom,seatMat,list.length);
  list.forEach((s,i)=>{dummy.position.set(s.x,s.y,s.z);dummy.rotation.set(0,s.yaw,0);dummy.updateMatrix();inst.setMatrixAt(i,dummy.matrix);inst.setColorAt(i,new THREE.Color(s.color));});
  inst.computeBoundingSphere();inst.receiveShadow=true;bowl.add(inst);
  seatInstances.push({inst,row:distantRows[sector],baked:false,emptyCount:empty.length,totalCount:list.length});
 }
 const nearSeats=buildNearSeatDetails(bowl,seats,seatMat);
 // Roof compression ring, radial cantilever trusses and suspended floodlights.
 const floodlights=[],trussGeometries=[];const trussBeam=(a,b,r=.13)=>{const delta=b.clone().sub(a),g=new THREE.CylinderGeometry(r,r,delta.length(),5);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0,1,0),delta.normalize()));g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);trussGeometries.push(g);};
 for(let j=0;j<72;j++){
  const t=j/72*TAU,p=superpoint(66.8,77.8,t,2.65),q=superpoint(105,121,t,2.65);p.y=46.5;q.y=44.8;trussBeam(p,q,.14);const lower=p.clone();lower.y-=2.6;trussBeam(lower,q,.13);trussBeam(p,lower,.1);
  for(let k=1;k<5;k++){const a=p.clone().lerp(q,k/5),b=p.clone().lerp(q,(k-1)/5);b.y-=2.6*(1-(k-1)/5);trussBeam(a,b,.08);}
  const lum=p.clone().lerp(q,.08),n=supernormal(66,78,t,2.65),yaw=Math.atan2(n.x,n.z);for(let k=0;k<(j%9===0?5:4);k++)floodlights.push({x:lum.x+n.z*(k-1.5)*.72,y:lum.y-1.25,z:lum.z-n.x*(k-1.5)*.72,yaw});
 }
 for(const [a,b,y,r]of[[66.6,77.6,46.4,.22],[83,97,48.2,.14],[104,120,44.5,.18]]){const pts=[];for(let j=0;j<256;j++){const p=superpoint(a,b,j/256*TAU,2.65);p.y=y;pts.push(p);}trussGeometries.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,true,'centripetal'),384,r,6,true));}
 const floodlightBanks=buildRoofFloodlightBanks(roofDetails,floodlights,floodlightFaces);
 const lensGlow=buildLensGlow(roofDetails,floodlights);
 const roofSteel=mat(0xa7afb0,{metalness:.40,roughness:.57});
 const trusses=mesh(mergeGeometry(trussGeometries),roofSteel,roofDetails);trusses.name='Radial roof trusses and compression rings';const trussSectors=partitionStaticMesh(trusses);
 const rim=[];for(let j=0;j<=384;j++){const p=superpoint(66.8,77.8,j/384*TAU,2.65);p.y=47.1;rim.push(p);}curveLine(roofDetails,rim,0xff274a);
 const logo=sign(root,'Allianz Arena',40,5.4,0,26.7,129.7,{fg:'#164c94',w:2048,h:256,font:185,weight:650,unique:true});
 const logoBack=sign(root,'Allianz Arena',40,5.4,0,26.7,-129.7,{fg:'#164c94',w:2048,h:256,font:185,weight:650,unique:true});logoBack.rotation.y=Math.PI;const logoDayMap=logo.material.map,logoNightMap=textTexture('Allianz Arena',{fg:'#ffffff',w:2048,h:256,font:185,weight:650});
 // LED scoreboards hang above the goal ends, facing the pitch.
 const screens=buildArenaScreens(bowl,batch,{dark,steel});
 // Continuous advertising boards around the edge of the grass.
 const adDefs=[['T',0xe22286],['Allianz',0x164c92],['adidas',0x111820],['Audi',0xefefee],['FC BAYERN',0xca1c37],['PAULANER',0x103f76]];
 for(const side of[-1,1])for(let j=0;j<12;j++){const [label,color]=adDefs[j%adDefs.length],z=-52+j*9.45;if(side<0&&Math.abs(z)<7)continue;const ad=sign(closeLabels,label,9.25,.95,side*40.5,.6,z,{bg:'#'+color.toString(16).padStart(6,'0'),fg:label==='Audi'?'#202632':'#ffffff',font:100});ad.rotation.y=side<0?Math.PI/2:-Math.PI/2;}
 for(const side of[-1,1])for(let j=0;j<8;j++){const[label,color]=adDefs[j%6],x=-33+j*9.45;if(side>0&&Math.abs(x-visitorPassage.x)<6)continue;const ad=sign(closeLabels,label,9.2,.95,x,.6,side*59.7,{bg:'#'+color.toString(16).padStart(6,'0'),fg:label==='Audi'?'#202632':'#ffffff',font:100});ad.rotation.y=side>0?Math.PI:0;}
 const {surface:pitchSurface,ball:matchBall,feedback}=buildPitch(bowl,batch,{white,dark,red,steel});
 // Double bank of dugouts with individual seats and transparent shelters.
 const dugouts=[];
 const dugoutGlass=mat(0xa5c6d9,{transparent:true,opacity:.23,metalness:.16,roughness:.26,side:THREE.DoubleSide,depthWrite:false,forceSinglePass:true});
 for(const z0 of[-18,18]){
  const g=buildDugoutShelter(bowl,z0,{dark,steel,red,glass:dugoutGlass});
  const detailed=new THREE.Group(),distant=new THREE.Group();detailed.name='Dugout upholstery and fittings';distant.name='Dugout seats at a distance';g.add(detailed,distant);distant.visible=false;
  for(let row=0;row<2;row++)for(let j=0;j<12;j++){
   const seat={x:.65-row*1.15,y:.4+row*.45,z:-7.1+j*1.28,yaw:Math.PI/2,red,metal:steel,dark};
   buildBucketSeat(detailed,seat);buildBucketSeat(distant,{...seat,compact:true});
  }
  compactGroup(detailed);compactGroup(distant);dugouts.push({position:g.position,detailed,distant});
 }
 batch.flush({sectors:12});compactGroup(closeLabels);const pitchside=buildPitchsideDetails(bowl);const hardware=partitionBowlHardware(structural,seatingTiers.slice(1).map(tier=>tier.y));const bowlLighting=buildBowlLighting(bowl),visibilityChanged=positionStateChanged(),stairwellOccluded=buildStairwellOcclusion();
 root.updateWorldMatrix(true,true);circulation.root.updateWorldMatrix(true,true);
 // Keep box culling limited to fixed children without independent visibility.
 // Their parent still controls room, roof, and bowl visibility.
 const staticSurfaces=[...(decks?.children??[]),...(trussSectors?.children??[]),...roofLining.children,...floodlightBanks.children,...aisleRails.children.flatMap(group=>group.children)];
 const cameraFrustum=buildWalkFrustum(),facesUpperBowl=buildUpperRevealView(),facesVisitorPortal=buildVisitorBowlView(cameraFrustum),cullStaticBatches=buildStaticBatchCulling([...structural.children.filter(mesh=>!hardware.covered.has(mesh)),...circulation.root.children,...seatInstances.map(({inst})=>inst)],staticSurfaces);
 const shellBounds=shellMeshes.map(shell=>shell.geometry.boundingBox.clone().applyMatrix4(shell.matrixWorld).expandByScalar(.18));
 const suspendBowl=suspendMatrixTraversal(bowl),suspendRoof=suspendMatrixTraversal(roof);
 const seatOrigin=v();let seatState=-1,seatRangeSquared=0,stairwellHidden=false,groundsBehindUpperBowl=false;
 function updateSeatSectors(position,high,low,playing,filled,compact,revealing,mobileWalking){
  const tunnel=position.x>-70&&position.x<-41&&Math.abs(position.z)<3.5&&position.y<3.5;
  const {curved,coarse}=seatingDetailLimits(high,low||revealing,playing,tunnel);
  const allowRows=mobileWalking&&!high&&!playing&&!filled;
  const keepPortalChairs=revealing&&position.y>30&&!low&&allowRows;
  const nextState=(high?1:0)|(filled?2:0)|(compact?4:0)|(!curved?8:0)|(allowRows?16:0)|(keepPortalChairs?32:0);
  if(seatState===nextState&&seatOrigin.distanceToSquared(position)<seatRangeSquared)return;
  seatState=nextState;seatOrigin.copy(position);
  let range=Infinity;
  for(const sector of seatInstances){
   const {inst,emptyCount,totalCount}=sector;
   const count=filled&&!high?emptyCount:totalCount;
   if(inst.count!==count)inst.count=count;
   const distance=curved?position.distanceTo(inst.boundingSphere.center):0;
   // By the triangle inequality the viewer cannot cross any sector's LOD
   // boundary until moving at least this far from the last check.
   if(curved)range=Math.min(range,Math.abs(distance-coarse),Math.abs(distance-curved));
   const nearDistance=allowRows?inst.boundingBox.distanceToPoint(position):0;
   let geometry=!curved||distance>coarse?farSeat:distance>curved?coarseSeat:compact?compactSeat:seatGeom;
   // The chairs next to the upper exit still need separate backs and bases.
   if(keepPortalChairs&&nearDistance<=8)geometry=coarseSeat;
   if(inst.geometry!==geometry)inst.geometry=geometry;
   if(allowRows&&(geometry===farSeat||keepPortalChairs))range=Math.min(range,Math.abs(nearDistance-8));
   const bake=allowRows&&geometry===farSeat&&nearDistance>8;
   if(bake!==sector.baked){sector.baked=bake;if(bake)inst.layers.disable(0);else inst.layers.enable(0);}
  }
  seatRangeSquared=Math.max(0,range-.000001)**2;
 }
 function syncDistantRows(){
  for(const {row,inst,baked} of seatInstances){const visible=baked&&inst.visible;if(row.visible!==visible)row.visible=visible;}
 }
 return {root,roof,circulation,bowl,matchBall,updateMatchEffects:feedback.update,resetMatchEffects:feedback.reset,get detailSeatCount(){return nearSeats.count;},get stairwellHidden(){return stairwellHidden;},get groundsBehindUpperBowl(){return groundsBehindUpperBowl;},setMatchday:screens.setMatchday,setMatchScore:screens.setMatchScore,seatCount:seats.length,seatPositions:seats,panelCount,tiers,
 update(camera,mode='orbit',high=false,low=false,playing=false,filled=false){
  const position=camera.position,walking=mode==='walk',width=typeof innerWidth==='number'?innerWidth:Infinity;
  const small=width<=760,compactWalk=small&&walking&&!high&&!low&&!playing;
  const mobileWalking=width<=1024&&walking&&!high&&!playing;
  const stadiumWalking=mobileWalking&&Math.abs(position.x)<120&&Math.abs(position.z)<140;
  const groundWalking=stadiumWalking&&position.y<5;
  const visitorReveal=groundWalking&&position.y<2.1&&Math.abs(position.x-visitorPassage.x)<visitorPassage.width/2+3&&position.z>visitorPassage.exitZ-5&&position.z<=visitorPassage.backZ;
  const view=stadiumWalking?cameraFrustum(camera):null;
  stairwellHidden=mobileWalking&&stairwellOccluded(camera,view);
  circulation.setMobileView(stadiumWalking&&!stairwellHidden,view);
  const revealing=stadiumWalking&&inUpperSeatReveal(position);
  // The same seating bowl masks the lower concourse for the first few
  // steps beyond the exit. Use the full view cone, even when turning in place.
  const atUpperAisle=stadiumWalking&&position.x>96&&position.x<upperThresholdLanding.x0&&
   position.y>36&&position.y<40.25&&position.z>-38&&position.z< -33;
  groundsBehindUpperBowl=(revealing||atUpperAisle)&&!stairwellHidden&&roof.visible&&facesUpperBowl(camera);
  const showBowl=!stairwellHidden&&bowlIsVisible(position,mode,facesVisitorPortal(camera,view));
  const state=(walking?1:0)|(high?2:0)|(low?4:0)|(playing?8:0)|(small?16:0)|(filled?32:0)|(stairwellHidden?64:0)|(groundsBehindUpperBowl?128:0)|(showBowl?256:0)|(stadiumWalking?512:0)|(visitorReveal?1024:0);
  const showArcade=(!stairwellHidden&&!groundsBehindUpperBowl)||position.y<=5;
  if(!playing&&circulation.root.visible!==showArcade)circulation.root.visible=showArcade;
  suspendBowl(!showBowl);suspendRoof(stairwellHidden);
  cullStaticBatches(stadiumWalking&&!stairwellHidden,view);
  if(stadiumWalking&&!stairwellHidden&&view.changed)syncDistantRows();
  const cullHardware=stadiumWalking&&!stairwellHidden;
  const upperHardware=cullHardware&&position.y>upperThresholdLanding.y+.4&&position.y<upperTierThreshold.top+3.05;
  hardware.update(cullHardware,upperHardware,view);
  const moved=visibilityChanged(position,state);
  if(moved||stadiumWalking&&view.changed){
   const showShell=!stairwellHidden&&!enclosedPlayerPosition(position);
   for(const [i,shell] of shellMeshes.entries()){
    const visible=showShell&&(!stadiumWalking||view.frustum.intersectsBox(shellBounds[i]))&&(shell.userData.shellSection===1||facadeSectorVisible(position,shell.userData.sectorCenter));
    if(shell.visible!==visible)shell.visible=visible;
    const detail=roofDetail.get(shell);
    if(moved&&detail){
     const geometry=stadiumWalking&&shellBounds[i].distanceToPoint(position)>65?detail.far:detail.near;
     if(shell.geometry!==geometry)shell.geometry=geometry;
    }
   }
  }
  if(!moved)return;
  if(stairwellHidden){
   if(roofLining.visible){
    if(bowl.visible)nearSeats.update(position,false);
    bowl.visible=roofDetails.visible=roofLining.visible=false;
   }
   return;
  }
  roofLining.visible=true;
  bowl.visible=showBowl;
  nearSeats.update(position,!playing&&bowl.visible&&(!low||walking),low?32:high?384:small?128:192,small&&walking&&!high);
  roofDetails.visible=bowl.visible||position.y>30;closeLabels.visible=position.length()<180;
  if(!showBowl)return;
  pitchSurface.update(camera,high,low,small);pitchside.update(position,low);
  for(const {position:location,detailed,distant} of dugouts){
   const compact=compactWalk&&position.distanceToSquared(location)>42**2;
   detailed.visible=!compact;distant.visible=compact;
  }
  // Near moulded seats and the walkable treads still use the ordinary meshes.
  // Keep detailed chairs at the landing but use the distant seat silhouette
  // through the narrow opening and until the visitor clears the stair apron.
  updateSeatSectors(position,high,low,playing,filled,compactWalk,revealing||visitorReveal,stadiumWalking);
  syncDistantRows();
 },night(n){
  bowlLighting.night(n);circulation.night(n);
  lensGlow.visible=n;
  roofSurface.material.emissiveIntensity=n?.22:.09;
  shellMaterial.color.set(n?0x813245:0xe5e8e4);
  shellMaterial.emissive.set(n?0xd11432:0x000000);
  shellMaterial.emissiveIntensity=n?.86:0;
  floodlightFaces.set(n?0xf7fbff:0xb9c6cb);logo.material.map=logoBack.material.map=n?logoNightMap:logoDayMap;
 }};
}

function buildPitch(root,batch,{white,dark,red,steel}){
 const apronMap=canvasTexture(512,512,drawApronArtwork);apronMap.wrapS=apronMap.wrapT=THREE.RepeatWrapping;apronMap.repeat.set(20,30);apronMap.anisotropy=4;
 const apron=mat(0xffffff,{map:apronMap,roughness:.97,...surfaceMaps('rubber',{channel:1,repeat:[.55,.55],strength:.12})});box(root,83,.15,120,0,-.12,0,apron);
 const turf=canvasTexture(1536,2368,drawPitchArtwork);
 const surface=buildPitchSurface(root,turf);
 const nets=[];
 for(const s of[-1,1]){
  const net=createGoalNetMaterial();nets.push(net);const g=new THREE.Group();g.position.z=s*52.5;if(s<0)g.rotation.y=Math.PI;root.add(g);
  for(const sign of [-1,1]){
   const x=sign*3.66,post=sign*5.12,back=sign*3.595;
   beam(g,v(x,.02,0),v(x,2.44,0),.06,white,12);
   // The narrow supports and their ties stay behind and outside the goal net.
   beam(g,v(post,.02,3.48),v(post,2.54,3.48),.028,steel,8);
   beam(g,v(back,2.44,1.93),v(post,2.54,3.48),.009,steel,6);
   beam(g,v(x,.02,0),v(back,.02,2.1),.016,steel,6);
  }
  beam(g,v(-3.66,2.44,0),v(3.66,2.44,0),.06,white,12);
  const meshNet=new THREE.LineSegments(buildGoalNetGeometry(),net.material);meshNet.name='Goal net with joined top, back and side panels';g.add(meshNet);compactGroup(g);
 }
 for(const x of[-34.3,34.3])for(const z of[-52.8,52.8]){cylinder(root,.022,1.5,x,.75,z,white,6);const f=box(root,.48,.32,.008,x+.24,1.35,z,red);}
 // Centre ball, pitch sprinklers, photographers' stools and broadcast cameras.
 const ball=buildMatchBall(root);
 for(const z of[-31,31]){const group=new THREE.Group();group.position.set(-40,0,z);root.add(group);beam(group,v(0,.1,0),v(0,1.6,0),.05,steel);for(const d of[-1,1])beam(group,v(0,1.1,0),v(.6*d,0,.5),.035,steel);box(group,.7,.4,1,0,1.75,0,dark);cylinder(group,.16,.2,0,1.9,.4,dark);}
 return{surface,ball,feedback:goalFeedbackController(nets)};
}
