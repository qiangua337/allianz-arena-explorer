import {landscapeMaterials,landscapePathGeometry,serviceLoopGeometry,buildSouthPromenade,buildSouthMarginalPlanting,buildNightGroundSpill} from './landscape-finishes.js';
import {esplanadeHeight as esplanadeY} from './access-layout.js';
import {compactStaticMeshes} from './scene-budget.js';
import {THREE,TAU,v,mat,mesh,box,beam,sign,fittedSign,cylinder,superpoint,ringGeometry,Batches,seeded,wallCollider} from './kit.js';

export {esplanadeY};

function buildSouthGate(group,b,colliders,{dark,metal,pale,lightMat}){
 const y=esplanadeY(178)+.055,columnY=esplanadeY(174)+.055,gateY=esplanadeY(179)+.055;
 const aluminum=mat(0xb9c1c3,{metalness:.55,roughness:.46});
 const entryGreen=new THREE.MeshBasicMaterial({color:0x35e298,toneMapped:false});
 // A folded fascia and a lined underside give the canopy a visible
 // thickness, with spans between the same six columns.
 b.add(104,.22,12,0,y+4.8,178,aluminum);
 b.add(104,1.08,.35,0,y+4.28,184.1,dark);
 b.add(104,.05,.49,0,y+3.75,184.1,aluminum);
 b.add(104,.14,.44,0,y+4.61,172.12,dark);
 for(const x of[-50,-30,-10,10,30,50]){
  const columnHeight=y+4.6-columnY;
  b.add(.38,columnHeight,.38,x,columnY+columnHeight/2,174,metal);
  b.add(.38,.18,.38,x,columnY+.09,174,dark);
  b.add(.37,.24,11.6,x,y+4.57,178,metal);
  wallCollider(colliders,x,174,.38,.38,columnY,y+4.6);
 }
 for(const x of[-40,-20,0,20,40]){
  b.add(19.7,.055,11.6,x,y+4.67,178,pale);
  b.add(19.7,.042,.065,x,y+3.80,184.28,lightMat);
  for(const offset of[-6.6,-3.3,0,3.3,6.6]){
   b.add(.035,.03,11.4,x+offset,y+4.634,178,aluminum);
  }
  for(const z of[174.3,181.4]){
   b.add(10,.08,.22,x,y+4.56,z,dark);
   b.add(9.9,.028,.11,x,y+4.508,z,lightMat);
  }
 }
 // Keep all three messages on the opaque fascia. A compact text region
 // uses the full atlas tile, preserving the umlaut in the walking view.
 for(const x of [-40,-20,0,20,40]){
  const title=Math.abs(x)===20?'SOUTH ENTRANCE':'HAUPTEINGANG SÜD';
  fittedSign(group,title,11.2,.96,x,y+4.30,184.31,{font:230,w:1536});
  for(const side of [-1,1])sign(group,'↓',.83,.83,x+side*6.45,y+4.30,184.31,{font:115,w:128,h:128,fg:'#8df4c1'});
 }
 // The cabinet's body, top and scanner have separate finishes. All details
 // sit within its original footprint, including the visible plinth.
 for(let i=0;i<10;i++)for(const side of[-1,1]){
  const x=side*(2.8+i*5);
  const y=gateY;
  b.add(.45,.10,1.7,x,y+.05,179,dark);
  b.add(.43,.96,1.64,x,y+.58,179,aluminum);
  b.add(.45,.07,1.68,x,y+1.095,179,metal);
  b.add(.36,.81,.022,x,y+.58,179.826,dark);
  b.add(.34,.16,.36,x,y+1.21,179.55,dark);
  b.add(.25,.025,.12,x,y+1.303,179.55,entryGreen);
  b.add(.24,.026,.024,x,y+1.23,179.724,entryGreen);
  for(const row of[.29,.36,.43])b.add(.24,.016,.013,x,y+row,179.841,metal);
  wallCollider(colliders,x,179,.45,1.7,y,y+1.35);
 }
}

function buildTicketBooths(b,colliders,{pale,dark,metal}){
 const window=mat(0x425862,{metalness:.24,roughness:.32});
 for(let i=0;i<12;i++){
  const x=(i<6?-1:1)*(6+(i%6)*8);
  b.add(.7,2.4,.7,x,-1.8,148,dark);
  b.add(6,.14,3,x,-2.93,158,dark);
  b.add(5.96,2.97,2.92,x,-1.415,158,pale);
  b.add(6,.13,3,x,.135,158,metal);
  b.add(4.8,1,.10,x,-.9,159.45,dark);
  for(const offset of[-1.55,0,1.55]){
   b.add(1.47,.83,.03,x+offset,-.9,159.49,window);
   b.add(1.47,.07,.018,x+offset,-.53,159.507,metal);
  }
  b.add(4.8,.08,.11,x,-1.41,159.44,metal);
  wallCollider(colliders,x,158,6,3,-2.9,.2);
 }
}

function treeGroves(){
 // Keep the same instance budget, but plant irregular groups with clearings
 // between them. The buffers include the outer crowns of each grove.
 const random=seeded(8301),positions=[],count=1070;
 while(positions.length<count){
  const cx=(random()-.5)*1760,cz=(random()-.5)*1860;
  if(Math.abs(cx)<190&&cz>-220&&cz<700)continue;
  if(Math.abs(cx-197)<44||Math.abs(cz+261)<40||Math.abs(cx+245)<48)continue;
  if(cx>-370&&cx< -170&&cz>-125&&cz<600)continue;
  if(((cx-375)/232)**2+((cz+40)/302)**2<1)continue;
  const size=3+Math.floor(random()*8),angle=random()*TAU;
  for(let i=0;i<size&&positions.length<count;i++){
   const radius=5*Math.sqrt(i)+random()*2,theta=angle+i*2.4;
   positions.push({x:cx+radius*Math.cos(theta),z:cz+radius*Math.sin(theta),s:3.1+random()*4.2,y:-12.2});
  }
 }
 return positions;
}

function addTreeBelt(parent,positions,random){
 const belt=new THREE.Group();belt.name='Fröttmaning trees';parent.add(belt);
 const trunkMaterial=mat(0x706650),trunkGeometry=new THREE.CylinderGeometry(.18,.28,4,5,1,true);
 const leaf=mat(0xffffff,{roughness:1,envMapIntensity:.02,vertexColors:true}),shade=[];
 const crownGeometry=new THREE.IcosahedronGeometry(1,1),foliage=crownGeometry.attributes.position;
 for(let i=0;i<foliage.count;i++){
  const x=foliage.getX(i),y=foliage.getY(i),z=foliage.getZ(i);
  const scale=.87+.1*Math.sin(x*9+y*5)+.08*Math.cos(z*8-y*6);
  foliage.setXYZ(i,x*scale,y*scale,z*scale);
  const light=.80+.42*y;
  shade.push(light,light,light);
 }
 crownGeometry.setAttribute('color',new THREE.Float32BufferAttribute(shade,3));
 crownGeometry.computeVertexNormals();
 crownGeometry.computeBoundingSphere();
 // A single bound for the 1.8 km belt submits every tree as soon as any
 // corner meets the view. Local bounds let Three cull entire groups.
 const tileSize=480,tiles=new Map();
 for(const tree of positions){
  const key=Math.floor(tree.x/tileSize)+','+Math.floor(tree.z/tileSize);
  if(!tiles.has(key))tiles.set(key,[]);
  const heading=random()*TAU,hue=.207+random()*.082,light=.25+random()*.13;
  tiles.get(key).push({tree,heading,hue,light});
 }
 const transform=new THREE.Object3D(),color=new THREE.Color();
 for(const trees of tiles.values()){
  const trunks=new THREE.InstancedMesh(trunkGeometry,trunkMaterial,trees.length);
  const crowns=new THREE.InstancedMesh(crownGeometry,leaf,trees.length);
  trees.forEach(({tree:{x,y,z,s},heading,hue,light},i)=>{
   transform.position.set(x,y+s*.35,z);
   transform.scale.set(1,s/4,1);
   transform.rotation.set(0,heading,0);
   transform.updateMatrix();trunks.setMatrixAt(i,transform.matrix);
   transform.position.y=y+s;
   transform.scale.set(s*.79,s*.83,s*.69);
   transform.updateMatrix();crowns.setMatrixAt(i,transform.matrix);
   crowns.setColorAt(i,color.setHSL(hue,.31,light,THREE.SRGBColorSpace));
  });
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  crowns.instanceColor.needsUpdate=true;
  crowns.castShadow=true;
  belt.add(trunks,crowns);
 }
}

export function buildWorld(scene){
 const group=new THREE.Group();group.name='Fröttmaning context | approximate surroundings';scene.add(group);const b=new Batches(group),colliders=[];
 // Highway markings and sleepers span kilometres. Keep the same instances in
 // local groups so a glimpse of one stretch does not submit every box.
 const transportTiles=new Map(),tileSize=160;
 function transportDetail(width,height,depth,x,y,z,material){
  const key=Math.floor(x/tileSize)+','+Math.floor(z/tileSize);
  let tile=transportTiles.get(key);
  if(!tile){
   const root=new THREE.Group();root.name='Road markings and rail sleepers · '+key;group.add(root);
   tile=new Batches(root);transportTiles.set(key,tile);
  }
  tile.add(width,height,depth,x,y,z,material);
 }
 const surfaces=landscapeMaterials(),concrete=surfaces.concrete,edge=mat(0x8b9294),grass=surfaces.grass,road=surfaces.road,pale=mat(0xd4d4c9),dark=mat(0x17252b),metal=mat(0x87959b,{metalness:.5,roughness:.55}),stripe=mat(0xc7ccbf),red=mat(0xc61935),blue=mat(0x173f75);
 const lightMat=new THREE.MeshBasicMaterial({color:0xfff0d0,toneMapped:false});
 const terrain=mesh(new THREE.PlaneGeometry(10000,10000),grass,group,0,-12.2,0);terrain.rotation.x=-Math.PI/2;
 mesh(ringGeometry(0,0,151,169,-3,2.8,256),concrete,group);
 // The esplanade is an elevated landscape above the car parks, not a flat parking lot.
 const deckGeom=new THREE.PlaneGeometry(136,543,20,60);deckGeom.rotateX(-Math.PI/2);
 const p=deckGeom.attributes.position;
 for(let i=0;i<p.count;i++){
  // Put more of the existing rows into the curved part of the grade.
  const row=Math.floor(i/21);
  const z=row<=30?134+86*row/30:220+457*(row-30)/30;
  p.setY(i,esplanadeY(z));p.setZ(i,z);
 }
 deckGeom.computeVertexNormals();mesh(deckGeom,grass,group);
 function ribbon(points,width){mesh(landscapePathGeometry(points,width,esplanadeY),surfaces.path,group);}
 ribbon([[0,222],[0,226],[-17,250],[-32,280],[-26,332],[4,413],[15,490],[5,574],[0,680]],13.6);
 ribbon([[-46,185],[-45,218],[-51,275],[-47,341],[-39,421],[-48,500],[-57,582],[-43,680]],9.5);
 ribbon([[46,185],[42,228],[49,290],[53,366],[42,435],[36,505],[42,581],[49,680]],9.5);
 buildSouthPromenade(group,esplanadeY,concrete);
 buildSouthMarginalPlanting(group,esplanadeY);
 buildSouthGate(group,b,colliders,{dark,metal,pale,lightMat});
 // Linear lightwells and open ramps cut down to the parking decks.
 for(let i=0;i<9;i++){
  const z=200+i*49,x=i%2?28:-28,y=esplanadeY(z)+.12;const angle=(i%2?1:-1)*.18;
  b.add(11,.12,29,x,y,z,dark,angle);b.add(.35,1,29,x-5.6,y+.45,z,edge,angle);b.add(.35,1,29,x+5.6,y+.45,z,edge,angle);b.add(11,.65,.35,x,y+.25,z-14.5,edge,angle);
  for(let j=0;j<8;j++){b.add(.5,.07,10,x-4.6+j*1.3,y+.12,z,pale,angle);}
  const s=sign(group,`P${Math.floor(i/3)+1}`,3.3,1.2,x,y+1.25,z+15.2,{fg:'#fff',bg:'#c31e39',font:150,w:512,h:200});
 }
 // Parking structures are visible at the western edge beneath the planted deck.
 for(let level=0;level<4;level++){const gg=new THREE.PlaneGeometry(138,530,1,24);gg.rotateX(-Math.PI/2);const pp=gg.attributes.position;for(let i=0;i<pp.count;i++){const z=pp.getZ(i)+405;pp.setZ(i,z);pp.setY(i,esplanadeY(z)-.25-level*2.4);}gg.computeVertexNormals();mesh(gg,edge,group);}
 for(let j=0;j<47;j++)for(const x of[-68,68])b.add(.6,8.5,.6,x,-7.1,146+j*11.4,edge);
 // Keep above-ground deck and landscaping visible over the concrete garage slab.
 for(let j=0;j<4;j++){const z=198+j*137;const s=sign(group,`P${j+1}  ·  PARKHAUS`,18,2.8,-70,-6.5,z,{bg:'#24313b',fg:'#f3f3ee',font:80,h:200});s.rotation.y=-Math.PI/2;}
 // Roads: eastern A9, northern A99, the local stadium loop and west service road.
 b.add(42,.15,1700,197,-11.9,70,road);b.add(1500,.15,36,150,-11.8,-261,road);b.add(9,.2,900,-165,-11.8,210,road);
 b.add(1,.32,1700,197,-11.55,70,edge);
 for(let i=0;i<140;i++)for(const x of[182,188,205,211])transportDetail(.12,.025,4,x,-11.79,-770+i*12,stripe);
 for(let i=0;i<124;i++)for(const z of[-273,-266,-254,-247])transportDetail(4,.025,.12,-600+i*12,-11.68,z,stripe);
 mesh(serviceLoopGeometry(),surfaces.path,group);
 // Rail depot and Fröttmaning underground station west of the esplanade.
 for(let j=0;j<8;j++){const x=-224-j*6;b.add(.13,.2,1100,x,-11.7,220,metal);b.add(.13,.2,1100,x+1.5,-11.7,220,metal);for(let i=0;i<80;i++)transportDetail(3,.08,.22,x+.75,-11.8,-320+i*14,edge);}
 for(let z=390;z<=520;z+=65){b.add(20,4.5,55,-204,-9.6,z,pale);b.add(21,.4,56,-204,-7.25,z,metal);for(let j=0;j<10;j++)b.add(.1,2.3,2,-193.9,-9.2,z-24+j*5,dark);}
 const station=sign(group,'U6   FRÖTTMANING',23,2,-193.6,-7.7,457,{fg:'#fff',bg:'#143d70',font:75,h:160});station.rotation.y=Math.PI/2;
 for(let track=0;track<2;track++)for(let c=0;c<6;c++){const x=-226-track*12,z=455+c*19;b.add(3.1,2.4,18,x,-10.3,z,blue);b.add(3.15,.6,14,x,-10,z,dark);b.add(3.2,.3,18,x,-8.9,z,pale);}
 // Maintenance halls and service buildings seen in the official aerial photographs.
 for(let j=0;j<6;j++){const x=-326+j*17;b.add(15,9,100,x,-7.4,255,pale);b.add(17,.45,102,x,-2.7,255,metal);for(let k=0;k<12;k++)b.add(.1,2.8,4,x+7.55,-6.5,210+k*8,dark);}
 for(let j=0;j<7;j++){const x=-310+(j%3)*46,z=-75+Math.floor(j/3)*52;b.add(38,7+j%3*2,35,x,-8+j%3,z,pale);b.add(39,.3,36,x,-4.4+j%3*2,z,metal);for(let k=0;k<9;k++)b.add(2,2,.08,x-16+k*4,-6.4+j%3,z+17.55,dark);}
 // Pedestrian bridges, security gates, ticket booths and entry signs.
 for(const z of[150,660]){b.add(55,.5,7,-100,-2.2,z,edge);b.add(55,1,.07,-100,-1.45,z-3.5,metal);b.add(55,1,.07,-100,-1.45,z+3.5,metal);b.add(1,9,1,-125,-7,z,edge);}
 buildTicketBooths(b,colliders,{pale,dark,metal});
 const welcomeZ=157.9;
 // Mount the wayfinding fascia on the booth roofs, above the open gap.
 for(const x of[-22,-6,6,22])b.add(.32,2.8,.45,x,-.99,welcomeZ,metal);
 b.add(49,2.6,.24,0,1.45,welcomeZ,red);
 sign(group,'WILLKOMMEN · ALLIANZ ARENA',33,1.8,0,1.45,welcomeZ+.125,{fg:'#fff',font:94,w:2048,h:160});
 const exitBoard=sign(group,'SÜDAUSGANG · SOUTH EXIT',49,2.6,0,1.45,welcomeZ-.125,{bg:'#366b58',fg:'#fff',font:95,h:160});
 exitBoard.rotation.y=Math.PI;
 for(const z of[-164,164])for(let i=0;i<9;i++)b.add(.22,1,.22,-25+i*6,-2.5,z,metal);
 // Curved balloon-headed lamps and street furniture.
 const lampPositions=[];for(let i=0;i<20;i++){const z=157+i*25;for(const side of[-1,1])lampPositions.push(v(side*(56+Math.sin(i*.9)*3),esplanadeY(z),z));}for(let i=0;i<20;i++){const p=superpoint(143,157,i/20*TAU,2.8);p.y=-3;if(p.z>140&&Math.abs(p.x)<5)continue;lampPositions.push(p);}
 const globeGeometry=new THREE.SphereGeometry(.72,8,8);const poleGeometry=new THREE.CylinderGeometry(.055,.08,7.6,6);const lamps=new THREE.InstancedMesh(globeGeometry,lightMat,lampPositions.length),poles=new THREE.InstancedMesh(poleGeometry,metal,lampPositions.length),d=new THREE.Object3D();lampPositions.forEach((p,i)=>{d.position.copy(p).add(v(0,8,0));d.scale.set(.58,1.2,.58);d.updateMatrix();lamps.setMatrixAt(i,d.matrix);d.position.copy(p).add(v(0,3.8,0));d.scale.set(1,1,1);d.updateMatrix();poles.setMatrixAt(i,d.matrix);});group.add(lamps,poles);
 const benchWood=mat(0x897251,{roughness:.78});
 for(const x of [-12,12]){
  const z=197,y=esplanadeY(z)+.055;
  b.add(3.25,.37,.71,x,y+.185,z,concrete);
  for(const slat of[-.23,-.08,.08,.23])b.add(3.34,.091,.137,x,y+.412,z+slat,benchWood);
  b.add(.11,.34,.19,x-1.62,y+.61,z,metal);
  b.add(.11,.34,.19,x+1.62,y+.61,z,metal);
  wallCollider(colliders,x,z,3.34,.71,y,y+.8);
 }
 for(let j=0;j<24;j++){
  const z=175+j*20,x=j%2?50:-50,y=esplanadeY(z);
  for(const slat of[-.17,0,.17])b.add(2,.081,.15,x,y+.51,z+slat,benchWood);
  for(const side of[-1,1])b.add(.1,.5,.45,x+side*.75,y+.25,z,metal);
  b.add(.65,.85,.65,x+3,y+.425,z,dark);
  b.add(.65,.055,.65,x+3,y+.875,z,metal);
  b.add(.35,.075,.014,x+3,y+.72,z+.328,metal);
 }
 for(let j=0;j<12;j++){const x=-58+j*10.5;b.add(.07,13,.07,x,3.5,135,metal);const flag=box(group,2.5,4,.04,x+1.25,7.5,135,j%2?whiteFlag():red);}
 // Cars and coaches around the service perimeter and highways.
 const random=seeded(113);const carColors=[mat(0xcad0d0),mat(0x283948),mat(0xb62338),mat(0xe4dfcc),mat(0x4f6268)];
 for(let j=0;j<84;j++){const x=j<48?181+Math.floor(random()*5)*6:-145-random()*25,z=-600+random()*1500,y=-11;const color=carColors[j%5];b.add(1.8,.8,4.3,x,y,z,color);b.add(1.55,.65,2.3,x,y+.65,z,dark);for(const zz of[-1.4,1.4])b.add(1.95,.45,.6,x,y-.35,z+zz,dark);}
 for(let j=0;j<12;j++){const x=-111+j*19,z=-190,y=-10.8;b.add(3,3.1,12,x,y+1,z,j%3?carColors[j%5]:red);b.add(3.05,1.2,10.3,x,y+1.7,z,dark);}
 for(const z of[-80,420]){b.add(.3,9,.3,174,-7,z,metal);b.add(.3,9,.3,220,-7,z,metal);b.add(47,.3,.3,197,-2.5,z,metal);const s=sign(group,'A9   MÜNCHEN   ↓',16,3.1,196,-3.7,z+.2,{bg:'#184d92',font:83,h:180});}
 // Fröttmaning Hill, the wind turbine, and the small Holy Cross church are contextual approximations.
 const hill=mesh(new THREE.SphereGeometry(140,48,18),mat(0x718761),group,375,-30,-40);hill.scale.set(1.5,.45,2);
 const turbine=new THREE.Group();turbine.position.set(390,24,-95);group.add(turbine);cylinder(turbine,1.1,80,0,40,0,pale,10);box(turbine,3,3.5,8,0,81,-2,pale);const rotor=new THREE.Group();rotor.position.set(0,81,3);turbine.add(rotor);mesh(new THREE.SphereGeometry(1.8,10,8),pale,rotor);for(let i=0;i<3;i++){const blade=box(rotor,1.4,36,.28,0,19,0,pale);blade.geometry.translate(0,-19,0);blade.position.set(0,0,0);blade.rotation.z=i*TAU/3;blade.geometry.translate(0,19,0);}
 const church=new THREE.Group();church.position.set(354,5,183);group.add(church);box(church,10,8,19,0,4,0,pale);const roofMesh=mesh(new THREE.ConeGeometry(9.5,5.5,4),mat(0x5c4a3c),church,0,10.5,0);roofMesh.rotation.y=Math.PI/4;roofMesh.scale.z=1.6;box(church,4.5,15,4.5,0,7.5,11,pale);mesh(new THREE.ConeGeometry(3.7,6,4),mat(0x5c4a3c),church,0,18,11);beam(church,v(0,20.5,11),v(0,23,11),.08,metal);beam(church,v(-.7,22,11),v(.7,22,11),.07,metal);
 // A belt of instanced trees keeps the surrounding open landscape visible at useful frame rates.
 addTreeBelt(group,treeGroves(),random);
 for(const tile of transportTiles.values())tile.flush();
 b.flush();
 const nightLights=[];for(const p of lampPositions.filter((_,i)=>i%5===0)){const l=new THREE.PointLight(0xffdda3,0,20,1.8);l.position.copy(p).add(v(0,6,0));group.add(l);nightLights.push(l);}
 const groundSpill=buildNightGroundSpill(group,lampPositions);groundSpill.setNight(false);let isNight=false;
 compactStaticMeshes(group,[rotor,...groundSpill.objects]);return {group,rotor,colliders,update(position){for(const l of nightLights)l.visible=isNight&&l.position.distanceTo(position)<45;},night(n){isNight=n;groundSpill.setNight(n);lightMat.color.set(n?0xffd99d:0xf5f0e2);nightLights.forEach(l=>{l.intensity=n?14:0;l.visible=n;});}};
 function whiteFlag(){return pale;}
}
