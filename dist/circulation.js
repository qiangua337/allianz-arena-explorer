import {compactStaticMeshes} from './scene-budget.js';
import {buildMobileArcadeBatches} from './spatial-batches.js';
import {surfaceMaps} from './visual-assets.js';
import {positionStateChanged} from './position-state.js';
import {finishReception,finishedBox,contactShadow} from './finishes.js';
import {inCoreShaft,publicWallOpening,clearCore,roomFootprint,roomSpecs} from './building-layout.js';
import {THREE,TAU,v,mat,mesh,box,beam,canvasTexture,repeatTex,floorTexture,ringGeometry,Batches,mergeGeometry,addCrest} from './kit.js';
import {ACCESS_BASE,ACCESS_TOP,accessStairs,perimeterFrames,perimeterPoint,perimeterNormal,stairwellAt,orientedCollider} from './access-layout.js';
import {visitorPassage,visitorWallOpening} from './tour-route.js';
import {arcadeInnerPoint,playerPublicOpening} from './player-area-layout.js';

// The shelf backs share the sign texture. Drawing the small items once per
// shop type keeps them readable without hundreds of individual box meshes.
function drawShelfBack(c,kind){
 const back=c.createLinearGradient(0,0,0,128);
 back.addColorStop(0,'#9b9690');back.addColorStop(.08,'#484a4a');
 back.addColorStop(.65,'#2a333a');back.addColorStop(1,'#141e27');
 c.fillStyle=back;c.fillRect(0,0,512,128);
 for(let i=0;i<6;i++){
  const x=i*85+1;
  c.fillStyle='#141d22';c.fillRect(x,0,3,128);
  c.fillStyle='#fff5d9';c.fillRect(x+8,3,70,2);
  if(kind==='FAN SHOP'){
   const light=i%3===1;
   c.save();c.translate(x+44,17);
   c.fillStyle=light?'#e6e6e1':'#b21632';
   c.beginPath();c.moveTo(-10,0);c.lineTo(-20,3);c.lineTo(-32,20);
   c.lineTo(-20,27);c.lineTo(-18,23);c.lineTo(-18,58);c.lineTo(18,58);
   c.lineTo(18,23);c.lineTo(20,27);c.lineTo(32,20);c.lineTo(20,3);c.lineTo(10,0);
   c.quadraticCurveTo(0,11,-10,0);c.fill();
   c.fillStyle=light?'#982435':'#ffeae6';c.textAlign='center';
   c.font='bold 24px Arial';c.fillText([9,10,6,7,1,42][i],0,38);
   c.restore();
   for(let pile=0;pile<3;pile++){
    c.fillStyle=pile===1?'#ebded8':'#ae1c32';c.fillRect(x+18,94+pile*6,50,5);
   }
  }else if(kind==='GETRÄNKE'){
   for(let row=0;row<3;row++)for(let bottle=0;bottle<5;bottle++){
    const left=x+9+bottle*14,top=10+row*40;
    c.fillStyle=['#627e89','#865430','#526f55'][i%3];
    c.fillRect(left,top+8,10,21);c.fillRect(left+3,top,4,10);
    c.fillStyle='#e9e2d2';c.fillRect(left,top+13,10,9);c.fillRect(left+2,top,6,2);
    c.fillStyle='#ffffff70';c.fillRect(left+1,top+9,1,18);
   }
  }else{
   c.fillStyle=i%2?'#e4ded3':'#892038';c.fillRect(x+15,17,57,70);
   c.fillStyle=i%2?'#314350':'#f4eae2';c.font='bold 10px Arial';c.textAlign='center';
   c.fillText(kind==='ARENA TOUR'?'TOUR':'INFO',x+43,37);
   c.strokeStyle=c.fillStyle;c.lineWidth=2;
   c.beginPath();c.ellipse(x+43,56,19,11,0,0,TAU);c.stroke();
   c.strokeRect(x+34,52,18,8);
   for(let row=0;row<4;row++)c.fillRect(x+22,95+row*5,42,3);
  }
 }
}

// One shared sign atlas and instanced architectural parts keep the pedestrian
// level detailed without adding a separate draw call for every door or label.
class SignAtlas{
 constructor(columns=8,rows=16){
  this.columns=columns;this.capacity=columns*rows;
  this.canvas=document.createElement('canvas');this.canvas.width=columns*512;this.canvas.height=rows*128;
  this.ctx=this.canvas.getContext('2d');this.cells=new Map();this.parts=new Map();
  this.texture=new THREE.CanvasTexture(this.canvas);this.texture.colorSpace=THREE.SRGBColorSpace;this.texture.anisotropy=8;
  this.material=new THREE.MeshBasicMaterial({map:this.texture,side:THREE.FrontSide,toneMapped:false});
 }
 add(parent,title,sub,w,h,x,y,z,yaw=0,{bg='#293943',fg='#f3f0e9',accent='#d9183e',tilt=0,style='label'}={}){
  const key=JSON.stringify([title,sub,bg,fg,accent,style,Math.round(w/h*100)]);let cell=this.cells.get(key);
  if(!cell){
   const index=this.cells.size;if(index>=this.capacity)throw Error('Wayfinding atlas capacity exceeded');
   cell={x:index%this.columns*512,y:Math.floor(index/this.columns)*128};this.cells.set(key,cell);
   const c=this.ctx;c.save();c.translate(cell.x,cell.y);c.fillStyle=bg;c.fillRect(0,0,512,128);
   if(style==='shelf')drawShelfBack(c,title);
   else this.drawLabel(c,title,sub,w,h,style,accent,fg);
   c.restore();
  }
  const g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++){const u=uv.getX(i),vv=uv.getY(i);uv.setXY(i,(cell.x+1+u*510)/this.canvas.width,1-(cell.y+1+(1-vv)*126)/this.canvas.height);}
  const matrix=new THREE.Matrix4().compose(v(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt,yaw,0,'YXZ')),v(1,1,1));g.applyMatrix4(matrix);
  if(!this.parts.has(parent))this.parts.set(parent,[]);this.parts.get(parent).push(g);
 }
 drawLabel(c,title,sub,w,h,style,accent,fg){
   c.fillStyle=accent;c.fillRect(0,0,8,128);const scale=(512/128)/(w/h);
   c.translate(262,0);c.scale(scale,1);c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';
   const maxWidth=464/scale;
   if(style==='map'){
    c.font='700 15px Arial';c.fillText(title,0,15,maxWidth);const r=Math.min(maxWidth*.23,42),cx=-maxWidth*.2,cy=73;
    c.lineWidth=6;c.strokeStyle='#ba2946';c.beginPath();c.ellipse(cx,cy,r,r*.77,0,0,TAU);c.stroke();c.lineWidth=1.5;c.strokeStyle='#657f88';c.beginPath();c.ellipse(cx,cy,r*.67,r*.51,0,0,TAU);c.stroke();
    c.fillStyle='#42775d';c.fillRect(cx-9,cy-14,18,28);c.strokeStyle='#d3e8d9';c.strokeRect(cx-7,cy-12,14,24);c.beginPath();c.moveTo(cx-7,cy);c.lineTo(cx+7,cy);c.stroke();
    for(let j=0;j<8;j++){const t=j/8*TAU;c.fillStyle=j===2?'#daac47':'#3b7061';c.beginPath();c.arc(cx+Math.cos(t)*r,cy+Math.sin(t)*r*.77,3,0,TAU);c.fill();}
    c.textAlign='left';c.fillStyle='#344b55';c.font='700 9px Arial';const tx=maxWidth*.12;c.fillText('EINGÄNGE',tx,49);c.fillText('WC / SERVICE',tx,70);c.fillText('TRIBÜNEN',tx,91);c.font='8px Arial';c.fillText('SÜD ↓  ·  NORD ↑',tx,110);
   }else{let size=sub?64:79;c.font=`700 ${size}px Arial, sans-serif`;if(c.measureText(title).width>maxWidth){size*=maxWidth/c.measureText(title).width;c.font=`700 ${size}px Arial, sans-serif`;}c.fillText(title,0,sub?48:66);if(sub){c.fillStyle=fg==='#f3f0e9'?'#d5dcdd':fg;c.font='500 27px Arial, sans-serif';c.fillText(sub,0,101,maxWidth);}}
 }
 finish(parent){const gs=this.parts.get(parent);if(gs?.length){const signMesh=mesh(mergeGeometry(gs),this.material,parent);signMesh.name='Batched architectural wayfinding';this.parts.delete(parent);}this.texture.needsUpdate=true;}
}

function architecturalTexture(type){
 return canvasTexture(1024,1024,(ctx)=>{
  let seed=851;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const divisions=type==='floor'?8:4;
  const panel=1024/divisions;
  ctx.fillStyle=type==='floor'?'#a9aca9':'#b6b7b2';ctx.fillRect(0,0,1024,1024);
  // Broad changes happen between pours; the fine stone and fine scratches
  // share the same single colour map as the existing joints.
  for(let x=0;x<divisions;x++)for(let y=0;y<divisions;y++){
   const lx=x*panel,ly=y*panel;
   ctx.fillStyle=random()<.48?'#36474307':'#f2ead008';ctx.fillRect(lx,ly,panel,panel);
   const gradient=ctx.createLinearGradient(lx,ly,lx+panel*.26,ly+panel);
   gradient.addColorStop(0,'#f1efda0b');gradient.addColorStop(.38,'#fcfbf400');gradient.addColorStop(1,'#59635f0d');
   ctx.fillStyle=gradient;ctx.fillRect(lx,ly,panel,panel);
  }
  for(let i=0;i<18500;i++){
   const light=random()<.5;ctx.fillStyle=light?'#52605d20':'#f0eee02b';
   const size=.45+random()*2.0;ctx.fillRect(random()*1024,random()*1024,size,size*.65);
  }
  ctx.strokeStyle=type==='floor'?'#636b6670':'#6c726554';ctx.lineWidth=type==='floor'?2:2.3;
  for(let i=0;i<=divisions;i++){const p=i*1024/divisions;ctx.beginPath();ctx.moveTo(p,0);ctx.lineTo(p,1024);ctx.moveTo(0,p);ctx.lineTo(1024,p);ctx.stroke();}
  if(type==='wall')for(let x=0;x<4;x++)for(let y=0;y<4;y++)for(const [dx,dy]of[[22,22],[233,22],[22,233],[233,233]]){
   const px=x*256+dx,py=y*256+dy;
   ctx.fillStyle='#6a716958';ctx.beginPath();ctx.arc(px,py,3.8,0,TAU);ctx.fill();
   ctx.fillStyle='#535a5351';ctx.beginPath();ctx.arc(px,py,2.3,0,TAU);ctx.fill();
  }
 });
}

function buildConcourseLightSpill(parent,fixtures){
 const pool=canvasTexture(64,64,(c,w,h)=>{
  const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
  g.addColorStop(0,'#ffffffc6');g.addColorStop(.31,'#ffffff85');g.addColorStop(.63,'#ffffff2b');g.addColorStop(1,'#ffffff00');
  c.fillStyle=g;c.fillRect(0,0,w,h);
 });
 const material=new THREE.MeshBasicMaterial({map:pool,color:0xffdcc0,transparent:true,opacity:.15,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
 const patch=new THREE.PlaneGeometry(6.6,4.3).rotateX(-Math.PI/2);
 const matrix=new THREE.Matrix4();
 const surfaces=fixtures.map(({x,z,yaw})=>{
  matrix.makeRotationY(yaw);matrix.setPosition(x,ACCESS_BASE+.018,z);
  return patch.clone().applyMatrix4(matrix);
 });
 const light=mesh(mergeGeometry(surfaces),material,parent);light.name='Baked floor light beneath concourse fixtures';
 patch.dispose();surfaces.forEach(surface=>surface.dispose());
 return light;
}

export function accessRingGeometry(a,b,aa,bb,y,holes=true){
 // A flat ring uses linear position and metre UVs between its two edges.
 // Keep interior bands only on the soffit where they let us cut stair holes.
 const points=[],uv=[],segments=384,bands=holes?16:1;
 for(let r=0;r<bands;r++)for(let i=0;i<segments;i++){
  const t=i/segments*TAU,u=(i+1)/segments*TAU,f=r/bands,ff=(r+1)/bands;
  const p=perimeterPoint(a+(aa-a)*f,b+(bb-b)*f,t),q=perimeterPoint(a+(aa-a)*ff,b+(bb-b)*ff,t),s=perimeterPoint(a+(aa-a)*ff,b+(bb-b)*ff,u),v0=perimeterPoint(a+(aa-a)*f,b+(bb-b)*f,u);
  const cx=(p.x+q.x+s.x+v0.x)/4,cz=(p.z+q.z+s.z+v0.z)/4;
  if(holes&&(stairwellAt(cx,cz,y)||inCoreShaft(cx,cz,.4)))continue;
  const vertices=[p,s,q,p,v0,s];for(const vertex of vertices){points.push(vertex.x,y,vertex.z);uv.push(vertex.x/12,vertex.z/12);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
}

export function buildCirculation(parent){
 const root=new THREE.Group();root.name='Detailed entrance arcade and eight access stairs';parent.add(root);
 const roof=new THREE.Group();roof.name='Entrance arcade ceiling';root.add(roof);
 const atlas=new SignAtlas(),batch=new Batches(root),roofBatch=new Batches(roof),colliders=[],lamps=[],stairSlabs=[],ceilingFixtures=[];let lightingNight=false;
 const floor=mat(0xf1f2ed,{map:repeatTex(architecturalTexture('floor'),1,1),roughness:.86,side:THREE.DoubleSide,...surfaceMaps('concrete',{channel:1,repeat:[.55,.55],strength:.12})});
 const wall=mat(0xe3e6e1,{map:repeatTex(architecturalTexture('wall'),2,2),roughness:.9,side:THREE.DoubleSide,...surfaceMaps('concrete',{channel:1,repeat:[.5,.5],strength:.16})});
 const column=mat(0xadb3ac,{roughness:.87}),edge=mat(0x555f63,{roughness:.6}),metal=mat(0x9faeb1,{metalness:.65,roughness:.35}),red=mat(0xb41b36,{roughness:.48}),pale=mat(0xe1e0d5),dark=mat(0x26343e),wood=mat(0xffffff,{map:repeatTex(floorTexture('wood'),2,1),roughness:.7});
 const glass=mat(0xb3d0d8,{transparent:true,opacity:.24,depthWrite:false,metalness:.18,roughness:.14,side:THREE.DoubleSide});
 const glow=new THREE.MeshBasicMaterial({color:0xfff1d5,toneMapped:false}),green=new THREE.MeshBasicMaterial({color:0x76d7a8,toneMapped:false});
 const ground=mesh(accessRingGeometry(72,90,121,139,ACCESS_BASE,false),floor,root);ground.name='Jointed concrete entrance paving';
 mesh(accessRingGeometry(91,108,99,116,ACCESS_BASE+.012,false),mat(0x8f9793,{map:floor.map,roughness:.9}),root);
 mesh(ringGeometry(111.2,128.2,111.45,128.45,ACCESS_BASE+.025),red,root);
 mesh(ringGeometry(116,133,116.5,133.5,ACCESS_BASE+.027),edge,root);
 const soffit=mat(0xd5d8d0,{roughness:.96,emissive:0x5c5c52,emissiveIntensity:.12,side:THREE.DoubleSide});
 mesh(accessRingGeometry(86,104,116,132,5.4),soffit,roof).name='Closed double-sided entrance soffit';
 const innerWall=[],wallUV=[],wallAngles=Array.from({length:385},(_,i)=>i/384*TAU);
 for(const x of[visitorPassage.x-visitorPassage.width/2,visitorPassage.x+visitorPassage.width/2])wallAngles.push(Math.acos(Math.sign(x)*Math.abs(x/86)**1.4));wallAngles.sort((a,b)=>a-b);
 let wallDistance=0;
 for(let i=0;i<wallAngles.length-1;i++){
  const t=wallAngles[i],u=wallAngles[i+1],p=arcadeInnerPoint(t),q=arcadeInnerPoint(u),cx=(p.x+q.x)/2,cz=(p.z+q.z)/2,y0=visitorWallOpening(cx,cz)?visitorPassage.head:playerPublicOpening(cx,cz)?1:ACCESS_BASE,y1=5.4;
  innerWall.push(p.x,y0,p.z,q.x,y0,q.z,p.x,y1,p.z,q.x,y0,q.z,q.x,y1,q.z,p.x,y1,p.z);
  // Measure along the curved wall, so formwork joints retain their width
  // when the promenade turns through a corner.
  const nextDistance=wallDistance+Math.hypot(q.x-p.x,q.z-p.z);
  wallUV.push(wallDistance/6,y0/4,nextDistance/6,y0/4,wallDistance/6,y1/4,nextDistance/6,y0/4,nextDistance/6,y1/4,wallDistance/6,y1/4);
  wallDistance=nextDistance;
  colliders.push(orientedCollider(cx,cz,Math.hypot(p.x-q.x,p.z-q.z)+.02,.18,y0,y1,Math.atan2(q.z-p.z,p.x-q.x)*-1));
 }
 const wallGeometry=new THREE.BufferGeometry();wallGeometry.setAttribute('position',new THREE.Float32BufferAttribute(innerWall,3));
 wallGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(wallUV,2));wallGeometry.computeVertexNormals();mesh(wallGeometry,wall,root).name='Continuous enclosure below the seating bowl';

 const frames=perimeterFrames(105,120,66),entries=new Set([0,5,16,27,38,49,60]);
 const services=['INFORMATION','ARENA TOUR','FAN SERVICE','WC','GETRÄNKE','FAN SHOP'];
 const placement=(frame,x,z)=>({x:frame.x+frame.normal.z*x+frame.normal.x*z,z:frame.z-frame.normal.x*x+frame.normal.z*z});
 function solid(frame,w,h,d,x,y,z,m,target=batch){const p=placement(frame,x,z);target.add(w,h,d,p.x,ACCESS_BASE+y,p.z,m,frame.yaw);}
 function label(frame,title,sub,w,h,x,y,z,options={}){const p=placement(frame,x,z);atlas.add(root,title,sub,w,h,p.x,ACCESS_BASE+y,p.z,frame.yaw,options);}
 function collision(frame,w,d,x,z,y0=ACCESS_BASE,y1=2){const p=placement(frame,x,z);colliders.push(orientedCollider(p.x,p.z,w,d,y0,y1,frame.yaw));}
 function obstacle(frame,w,h,d,x,y,z,m){
  solid(frame,w,h,d,x,y,z,m);
  collision(frame,w,d,x,z,ACCESS_BASE+y-h/2,ACCESS_BASE+y+h/2);
 }

 for(const frame of frames){
  if(clearCore(frame.x,frame.z))continue;
  const i=frame.index,w=frame.spacing-.35,half=w/2,letter='ABCDEFGHJKLMNPRS'[Math.floor(i/4)%16],entry=entries.has(i),kind=services[Math.floor(i/3)%services.length];
  obstacle(frame,.58,8.3,.72,-half-.18,4.15,0,column);obstacle(frame,.8,.28,.95,-half-.18,.14,0,edge);
  const columnFoot=placement(frame,-half-.18,0);contactShadow(root,1.8,1.8,columnFoot.x,ACCESS_BASE+.009,columnFoot.z,.24);
  solid(frame,w,.6,.74,0,8.0,0,column);if(!entry)solid(frame,w,.34,.34,0,.17,-.4,edge);
  solid(frame,w-.4,1.5,.3,0,6.75,-.3,pale);
  for(let slot=0;slot<8;slot++)solid(frame,w-.7,.035,.055,0,6.16+slot*.16,-.09,metal);
  solid(frame,w,.08,.26,0,5.78,-.18,edge);
  if(entry){
   const opening=6.4,sideWidth=(w-opening)/2;
   for(const side of[-1,1]){
    obstacle(frame,sideWidth,5.4,.2,side*(opening/2+sideWidth/2),2.9,-.24,glass);
    obstacle(frame,.14,5.6,.2,side*opening/2,2.8,-.1,metal);
    solid(frame,.12,3.4,1.8,side*3.1,1.7,-1.12,glass);
    solid(frame,.07,3.4,1.85,side*3.1,1.7,-1.12,metal);
    collision(frame,.16,1.85,side*3.1,-1.12);
   }
   solid(frame,opening,.65,.26,0,5.35,.04,red);
   const name=i===16?'EINGANG SÜD':i===49?'EINGANG NORD':'EINGANG '+letter;
   label(frame,name,'ALLIANZ ARENA  ·  WILLKOMMEN',opening-.2,.62,0,5.35,.2,{bg:'#a81732'});
   label(frame,'↓','OFFENER DURCHGANG',2.3,.78,0,4.45,.12,{bg:'#286d53',accent:'#8ce3ac'});
   for(const side of[-1,1]){solid(frame,.43,1.05,1.25,side*2.15,.525,-.55,metal);solid(frame,.24,.06,.24,side*2.15,1.11,-.3,green);collision(frame,.43,1.25,side*2.15,-.55,ACCESS_BASE,ACCESS_BASE+1.1);}
  }else{
   if(kind==='WC')obstacle(frame,w-.14,5.6,.18,0,2.8,-1.8,wall);
   obstacle(frame,w-.3,4.7,.13,0,2.95,-.35,glass);
   for(const x of[-half+.2,-w/4,0,w/4,half-.2])solid(frame,.09,5.4,.16,x,2.7,-.2,metal);
   solid(frame,w-.2,.1,.18,0,5.38,-.18,metal);solid(frame,w-.2,.1,.18,0,.65,-.18,metal);
   label(frame,kind,kind==='WC'?'DAMEN  ·  HERREN  ·  BARRIEREFREI':'SERVICE  ·  ALLIANZ ARENA',w-.6,.68,0,5.45,.02,{bg:kind==='WC'?'#34474f':'#a91b35'});
   const inward=placement(frame,0,-1.95);
   atlas.add(root,kind,kind==='WC'?'DAMEN · HERREN':'SERVICE · ALLIANZ ARENA',w-.6,.68,inward.x,ACCESS_BASE+5.45,inward.z,frame.yaw+Math.PI,{bg:kind==='WC'?'#34474f':'#a91b35'});
   if(kind==='WC'){
    for(const side of[-1,1]){solid(frame,1.7,3.25,.16,side*2.1,1.625,-1.94,edge);solid(frame,.65,.055,.09,side*2.1,1.05,-2.05,metal);const p=placement(frame,side*2.1,-2.04);atlas.add(root,side<0?'WC D':'WC H','TOILETTEN',1.45,.62,p.x,ACCESS_BASE+2.5,p.z,frame.yaw+Math.PI,{bg:'#365164'});collision(frame,1.7,.18,side*2.1,-1.94);}
   }else{
    solid(frame,w-1,1.12,.9,0,.56,-2.45,kind==='FAN SHOP'?red:wood);solid(frame,w-.8,.1,1.1,0,1.17,-2.47,pale);
    solid(frame,1.0,.55,.08,-1.3,1.55,-2.25,dark);solid(frame,.12,.32,.25,-1.3,1.25,-2.25,metal);
    const display=placement(frame,0,-.66);
    atlas.add(root,kind,'',w-1,2.48,display.x,ACCESS_BASE+2.12,display.z,frame.yaw+Math.PI,{style:'shelf'});
    const rails=kind==='GETRÄNKE'?[.88,1.65,2.45]:[.88,1.65];
    for(const y of rails)solid(frame,w-1,.065,.51,0,y,-.87,metal);
    solid(frame,w-1,.08,.54,0,3.38,-.87,dark);
    solid(frame,w-1.2,.025,.14,0,3.33,-1.05,glow);
    solid(frame,w-1.05,.13,.05,0,.09,-2.91,edge);
    for(const x of [-.33,-.17,0,.17,.33])solid(frame,.022,.97,.025,x*w,.64,-2.91,edge);
    const menu=placement(frame,0,-.99);
    const [title,sub]=kind==='GETRÄNKE'?['GETRÄNKE','KAFFEE  ·  WASSER  ·  SOFTDRINKS']:
     kind==='FAN SHOP'?['FAN SHOP','TRIKOTS  ·  SCHALS  ·  CAPS']:[kind,'ALLIANZ ARENA  ·  MÜNCHEN'];
    atlas.add(root,title,sub,w-1,.9,menu.x,ACCESS_BASE+3.89,menu.z,frame.yaw+Math.PI,{bg:'#202f39',fg:'#fff3df',accent:'#cb2640'});
    collision(frame,w-.8,1.1,0,-2.47,ACCESS_BASE,ACCESS_BASE+1.25);
   }
   for(const side of[-1,1]){solid(frame,.08,5.5,.1,side*(half-.13),2.75,-.2,metal);}
  }
  // The route remains between the fixtures, with furniture grouped beside each bay.
  if(i%3===1&&!entry){
   solid(frame,2.5,.12,.64,0,.51,4.7,wood);solid(frame,2.5,.68,.1,0,.9,4.98,wood);
   for(const x of[-.9,.9])solid(frame,.12,.48,.55,x,.24,4.7,metal);
   collision(frame,2.5,.8,0,4.8,ACCESS_BASE,ACCESS_BASE+1.3);
   solid(frame,.55,.94,.55,2.2,.47,4.7,edge);solid(frame,.58,.06,.58,2.2,.97,4.7,metal);collision(frame,.6,.6,2.2,4.7,ACCESS_BASE,ACCESS_BASE+1.0);
   label(frame,'RECYCLE','PAPIER / REST',.42,.42,2.2,.59,5.005,{bg:'#3f5559',accent:'#63a28a'});
  }
  if(i%4===0){
   obstacle(frame,1.3,2.25,.12,half+.04,2.1,.46,edge);
   label(frame,i%8===0?'ARENA TOUR':'MIA SAN MIA',i%8===0?'TOUR & MUSEUM':'FC BAYERN MÜNCHEN',1.16,2.08,half+.04,2.1,.54,{bg:'#ae1935',accent:'#f0e6d6'});
  }
  if(i%6===0){solid(frame,.75,1.0,.2,-half+.7,1.1,-.03,red);label(frame,'F','FEUERLÖSCHER',.48,.65,-half+.7,1.1,.09,{bg:'#b91d36',accent:'#fff'});}
  const cp=perimeterPoint(92,109,frame.t),normal=frame.normal;
  roofBatch.add(5.8,.22,.42,cp.x,4.85,cp.z,metal,frame.yaw);
  roofBatch.add(3.6,.05,.32,cp.x+normal.x*7.8,5.06,cp.z+normal.z*7.8,glow,frame.yaw);
  ceilingFixtures.push({x:cp.x+normal.x*7.8,z:cp.z+normal.z*7.8,yaw:frame.yaw});
  roofBatch.add(.22,.04,3.2,cp.x+normal.x*3.1,5.0,cp.z+normal.z*3.1,edge,frame.yaw);
  if(i%4===1){atlas.add(root,letter,'BLOCK '+(101+i)+' →',1.7,1.2,cp.x+normal.x*11.6,3.95,cp.z+normal.z*11.6,frame.yaw,{bg:'#354950'});}
 }

 // Inner service enclosure has joints, actual door leaves and human-scale maps.
 for(const original of perimeterFrames(86.2,104.2,32)){
  const point=arcadeInnerPoint(original.t),before=arcadeInnerPoint(original.t-.0001),after=arcadeInnerPoint(original.t+.0001),nx=after.z-before.z,nz=before.x-after.x,length=Math.hypot(nx,nz),normal={x:nx/length,z:nz/length},frame={...original,x:point.x+normal.x*.2,z:point.z+normal.z*.2,normal,yaw:Math.atan2(normal.x,normal.z)};
  const n=frame.normal,p={x:frame.x+n.x*.16,z:frame.z+n.z*.16};
  if(playerPublicOpening(p.x,p.z))continue;
  if(p.z>95&&Math.abs(p.x-visitorPassage.x)<7)continue;
  batch.add(.1,6.5,.1,p.x,ACCESS_BASE+3.25,p.z,metal,frame.yaw);
  if(frame.index%4===0){
   batch.add(2.05,3.2,.17,p.x+n.x*.12,ACCESS_BASE+1.6,p.z+n.z*.12,edge,frame.yaw);
   atlas.add(root,'设备间','仅工作人员',1.6,.5,p.x+n.x*.23,ACCESS_BASE+2.38,p.z+n.z*.23,frame.yaw,{bg:'#566469'});
  }else if(frame.index%4===2){
   atlas.add(root,'ARENA PLAN','EINGÄNGE  ·  WC  ·  SERVICE',2.2,1.45,p.x+n.x*.18,ACCESS_BASE+2.0,p.z+n.z*.18,frame.yaw,{bg:'#e5e3d9',fg:'#263b46',style:'map'});
   const x=p.x+2.5*n.z+n.x*.55,z=p.z-2.5*n.x+n.z*.55;bNewMachine(x,z,frame);
  }else atlas.add(root,'AUSGANG →','EXIT  ·  ESPLANADE',2.6,.65,p.x+n.x*.18,ACCESS_BASE+3.0,p.z+n.z*.18,frame.yaw,{bg:'#326c55',accent:'#a4d8af'});
  if(frame.index%4===1){
   const x=p.x+n.x*2.3,z=p.z+n.z*2.3;
   batch.add(3,.14,.72,x,ACCESS_BASE+.55,z,wood,frame.yaw);batch.add(3,.6,.12,x-n.x*.3,ACCESS_BASE+.88,z-n.z*.3,wood,frame.yaw);
   for(const side of[-1,1])batch.add(.12,.5,.58,x+side*1.15*n.z,ACCESS_BASE+.25,z-side*1.15*n.x,metal,frame.yaw);
   colliders.push(orientedCollider(x,z,3,.9,ACCESS_BASE,ACCESS_BASE+1.2,frame.yaw));
   const bx=x+2.35*n.z,bz=z-2.35*n.x;batch.add(.65,1,.65,bx,ACCESS_BASE+.5,bz,edge,frame.yaw);
   atlas.add(root,'RECYCLE','PAPIER / REST',.52,.48,bx+n.x*.34,ACCESS_BASE+.65,bz+n.z*.34,frame.yaw,{bg:'#3f6960'});
   colliders.push(orientedCollider(bx,bz,.65,.65,ACCESS_BASE,ACCESS_BASE+1,frame.yaw));
  }
 }

 function bNewMachine(x,z,frame){const n=frame.normal;batch.add(1.15,2.15,.7,x,ACCESS_BASE+1.075,z,edge,frame.yaw);batch.add(.8,.7,.025,x+n.x*.36,ACCESS_BASE+1.5,z+n.z*.36,dark,frame.yaw);atlas.add(root,'TICKETS','KARTEN / INFO',.75,.6,x+n.x*.38,ACCESS_BASE+1.5,z+n.z*.38,frame.yaw,{bg:'#244f6a',accent:'#8dc8d9'});batch.add(.55,.045,.055,x+n.x*.37,ACCESS_BASE+.72,z+n.z*.37,metal,frame.yaw);colliders.push(orientedCollider(x,z,1.15,.7,ACCESS_BASE,ACCESS_BASE+2.15,frame.yaw));}

 for(const stair of accessStairs){
  const width=stair.width,depth=stair.run/stair.steps;
  const world=(x,z)=>({x:stair.x+stair.nz*x+stair.nx*z,z:stair.z-stair.nx*x+stair.nz*z});
  for(let r=0;r<stair.steps;r++){
   const p=world(0,-(r+.5)*depth),h=(r+1)*stair.rise;
   batch.add(width,.24,depth+.012,p.x,ACCESS_BASE+h-.12,p.z,column,stair.yaw);
   batch.add(width-.12,.018,.045,p.x-stair.nx*(depth*.43),ACCESS_BASE+h+.012,p.z-stair.nz*(depth*.43),pale,stair.yaw);
   if(r%6===0)for(const side of[-1,1]){const q=world(side*(width/2-.08),-(r+.5)*depth);batch.add(.055,1.08,.055,q.x,ACCESS_BASE+h+.54,q.z,metal);}
  }
  for(const side of[-1,1]){
   const a=world(side*(width/2-.08),-.1),b=world(side*(width/2-.08),-stair.run);
   beam(root,v(a.x,ACCESS_BASE+1.08,a.z),v(b.x,ACCESS_TOP+1.08,b.z),.045,metal,8);
   for(let r=0;r<stair.steps;r+=4){const p=world(side*(width/2-.08),-(r+2)*depth),h=ACCESS_BASE+r*stair.rise;colliders.push(orientedCollider(p.x,p.z,.12,depth*4,h,h+1.6,stair.yaw));}
  }
  const slab=[];
  function quad(a,b,c,d){for(const p of[a,b,c,a,c,d])slab.push(p.x,p.y,p.z);}
  const corner=(side,a,below)=>{const p=world(side*width/2,-a);return{x:p.x,y:ACCESS_BASE+a/stair.run*(ACCESS_TOP-ACCESS_BASE)-below,z:p.z};};
  const a=corner(-1,0,.23),b=corner(1,0,.23),c=corner(1,stair.run,.23),d=corner(-1,stair.run,.23),aa=corner(-1,0,.55),bb=corner(1,0,.55),cc=corner(1,stair.run,.55),dd=corner(-1,stair.run,.55);
  quad(a,b,c,d);quad(aa,dd,cc,bb);quad(a,d,dd,aa);quad(b,bb,cc,c);quad(d,c,cc,dd);
  const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.Float32BufferAttribute(slab,3));sg.computeVertexNormals();stairSlabs.push(sg);
  for(const fraction of[.32,.65,.94]){const p=world(0,-stair.run*fraction),h=(ACCESS_TOP-ACCESS_BASE)*fraction-.56;for(const side of[-1,1]){const q=world(side*(width/2-.35),-stair.run*fraction);batch.add(.42,h,.42,q.x,ACCESS_BASE+h/2,q.z,column);colliders.push(orientedCollider(q.x,q.z,.42,.42,ACCESS_BASE,ACCESS_BASE+h));}batch.add(width,.35,.5,p.x,ACCESS_BASE+h-.15,p.z,column,stair.yaw);}
  const landing=world(0,-stair.run-1.0);batch.add(width,.2,2.4,landing.x,ACCESS_TOP-.1,landing.z,column,stair.yaw);
  const pole=world(-width/2-1.05,.6);batch.add(.28,5.0,.28,pole.x,ACCESS_BASE+2.5,pole.z,metal);
  atlas.add(root,stair.id,'TRIBÜNE ↑',1.55,2.25,pole.x+stair.nx*.18,ACCESS_BASE+3.6,pole.z+stair.nz*.18,stair.yaw,{bg:'#a81732'});
  const approach=world(0,3.5);atlas.add(root,'↑ '+stair.id,'TRIBÜNE',2.1,1.4,approach.x,ACCESS_BASE+.035,approach.z,stair.yaw,{bg:'#666f6c',tilt:-Math.PI/2});
  const entry=world(0,-stair.run*.64),h=ACCESS_BASE+(ACCESS_TOP-ACCESS_BASE)*.64;
  for(const side of[-1,1]){const p=world(side*(width/2+.32),-stair.run*.64);batch.add(.34,4.3,.44,p.x,h+2.15,p.z,metal,stair.yaw);}
  batch.add(width+.95,.42,.48,entry.x,h+4.1,entry.z,metal,stair.yaw);
  atlas.add(root,'ZUGANG '+stair.id,'BLOCK 201–248',width+.4,.65,entry.x+stair.nx*.28,h+3.95,entry.z+stair.nz*.28,stair.yaw,{bg:'#a81732'});
  const light=new THREE.PointLight(0xffe4bb,0,33,1.8);light.position.set(stair.topX+stair.nx*3,3.8,stair.topZ+stair.nz*3);root.add(light);lamps.push(light);
 }
 mesh(mergeGeometry(stairSlabs),mat(0x9b9e99,{roughness:.87,side:THREE.DoubleSide}),root).name='Sloped reinforced concrete stair soffits';

 // Arrival information islands sit on the sides, not in the central entrance lane.
 finishedBox(root,12,2.9,.16,0,ACCESS_BASE+2.55,104.3,dark,.035);
 for(const y of[1.13,3.97])batch.add(11.92,.045,.055,0,ACCESS_BASE+y,104.401,metal);
 for(const x of[-5.82,-2.7,2.7,5.82])batch.add(.034,2.78,.036,x,ACCESS_BASE+2.55,104.399,metal);
 batch.add(11.7,.025,.055,0,ACCESS_BASE+1.20,104.417,red);
 colliders.push(orientedCollider(0,104.3,12,.16,ACCESS_BASE+1.1,ACCESS_BASE+4));
 addCrest(root,1.10,0,ACCESS_BASE+3.26,104.421);
 atlas.add(root,'ALLIANZ ARENA','GÄSTESERVICE · 游客接待',4.78,1.10,0,ACCESS_BASE+2.12,104.42,0,{bg:'#293943',accent:'#293943'});
 const arrivalDirectory=new THREE.Group();arrivalDirectory.name='South entrance destination directory';root.add(arrivalDirectory);
 const lobbyDirectory=new SignAtlas(4,2);
 lobbyDirectory.add(arrivalDirectory,'SÜD','SOUTH ENTRANCE',2.05,.96,-3.95,ACCESS_BASE+2.45,104.43,0,{bg:'#a71936',accent:'#d8bb85'});
 lobbyDirectory.add(arrivalDirectory,'参观从这里开始','ARENA TOUR · INFORMATION',2.56,.56,3.94,ACCESS_BASE+2.48,104.43,0,{bg:'#293943',accent:'#ba2946'});
 // The west path to T3 branches outside the reception hall. Keep the sign
 // alongside the walking area and point both faces toward the same path.
 const guideX=-6.35,guideZ=123.5,guideY=ACCESS_BASE;
 finishedBox(arrivalDirectory,2.85,.16,.57,guideX,guideY+.08,guideZ,edge,.035);
 finishedBox(arrivalDirectory,2.70,1.72,.18,guideX,guideY+.99,guideZ,dark,.035);
 lobbyDirectory.add(arrivalDirectory,'← T3 公共楼梯','荣誉展厅 · 西侧外环',2.59,.94,guideX,guideY+1.35,guideZ+.098,0,{bg:'#354e57',accent:'#d4b17b'});
 lobbyDirectory.add(arrivalDirectory,'T3 公共楼梯 →','荣誉展厅 · 西侧外环',2.59,.94,guideX,guideY+1.35,guideZ-.098,Math.PI,{bg:'#354e57',accent:'#d4b17b'});
 lobbyDirectory.add(arrivalDirectory,'接待大厅 ↑','WELCOME ZONE SOUTH',2.59,.44,guideX,guideY+.59,guideZ+.1,0,{bg:'#8e2335',accent:'#c9314c'});
 lobbyDirectory.add(arrivalDirectory,'南侧正门 ↑','SÜDAUSGANG',2.59,.44,guideX,guideY+.59,guideZ-.1,Math.PI,{bg:'#366b58',accent:'#70ad8e'});
 lobbyDirectory.finish(arrivalDirectory);
 colliders.push(orientedCollider(guideX,guideZ,2.85,.57,guideY,guideY+1.85));
 atlas.add(root,'接待大厅','导览与咨询 · INFORMATION',5,1.8,0,ACCESS_BASE+.035,112,0,{bg:'#626361',tilt:-Math.PI/2});
 for(const x of[-8,8]){

  atlas.add(root,x<0?'参观咨询':'接待中心',x<0?'ARENA TOUR':'BESUCHERSERVICE',3.05,.50,x,ACCESS_BASE+.60,108.105,0,{bg:'#8e2335',accent:'#8e2335'});

  colliders.push(orientedCollider(x,107.5,4.85,1.35,ACCESS_BASE,ACCESS_BASE+1.3));
 }
 // The first turn is shared, then the grass entrance branches away from
 // the route around the east ring to the public stair. Signs face each
 // approach so the arrows match the visitor's direction of travel.
 const junctionSigns=new THREE.Group();junctionSigns.name='Reception junction wayfinding';
 const routeSigns=new SignAtlas(4,4);
 const fieldColor='#875e1c',stairsColor='#354e57',lobbyColor='#366b58';
 function junctionBoard(x,z,yaw,front,back=[]){
  const y=ACCESS_BASE+3.55,width=5.6,height=1.24,top=y+height/2;
  batch.add(width,height,.14,x,y,z,dark,yaw);
  for(const side of[-1,1]){
   const offset=side*(width/2-.45),length=5.4-top;
   batch.add(.05,length,.05,x+Math.cos(yaw)*offset,top+length/2,z-Math.sin(yaw)*offset,metal);
  }
  function face(rows,angle){
   const nx=Math.sin(angle)*.08,nz=Math.cos(angle)*.08;
   rows.forEach(([title,sub,bg],i)=>{
    routeSigns.add(junctionSigns,title,sub,width-.12,.54,x+nx,y+(.5-i)*.58,z+nz,angle,{bg,accent:bg});
   });
  }
  face(front,yaw);
  face(back,yaw+Math.PI);
 }
 junctionBoard(0,108.8,0,[
  ['草坪参观 →','VISITOR PASSAGE',fieldColor],
  ['公共楼梯 →','商店 · 展厅 · 包厢',stairsColor]
 ],[
  ['南侧正门 ↑','SÜDAUSGANG',lobbyColor],
  ['← 接待柜台 →','INFORMATION',stairsColor]
 ]);
 junctionBoard(visitorPassage.x+4,113,-Math.PI/2,[
  ['← 草坪参观','VISITOR PASSAGE',fieldColor],
  ['公共楼梯 ↑','沿环廊前往上层看台',stairsColor]
 ],[
  ['草坪参观 →','VISITOR PASSAGE',fieldColor],
  ['接待大厅 ↑','SOUTH LOBBY',lobbyColor]
 ]);
 junctionBoard(visitorPassage.x,107.5,Math.PI,[
  ['← 公共楼梯','商店 · 展厅 · 包厢',stairsColor],
  ['接待大厅 →','SOUTH LOBBY',lobbyColor]
 ],[
  ['草坪参观 ↑','VISITOR PASSAGE',fieldColor],
  ['公共楼梯 →','商店 · 展厅 · 包厢',stairsColor]
 ]);
 routeSigns.finish(junctionSigns);
 // A real, lit opening leads under the lower seating tier and onto the pitch.
 const visit=visitorPassage,clear=visit.width,wallDepth=visit.backZ-visit.rampZ;
 batch.add(clear,.16,wallDepth,visit.x,ACCESS_BASE-.08,(visit.backZ+visit.rampZ)/2,floor);
 roofBatch.add(clear+.35,.16,wallDepth,visit.x,visit.head-.08,(visit.backZ+visit.rampZ)/2,pale);
 for(const side of[-1,1]){
  const x=visit.x+side*(clear/2+.1);batch.add(.2,visit.head-ACCESS_BASE,wallDepth,x,(visit.head+ACCESS_BASE)/2,(visit.backZ+visit.rampZ)/2,wall);
  batch.add(.035,.19,wallDepth,x-side*.118,ACCESS_BASE+.095,(visit.backZ+visit.rampZ)/2,dark);
  batch.add(.045,.036,wallDepth,x-side*.126,ACCESS_BASE+.26,(visit.backZ+visit.rampZ)/2,red);
  batch.add(.36,4.5,.75,visit.x+side*(clear/2+.12),ACCESS_BASE+2.25,visit.entryZ+.15,red);
  colliders.push(orientedCollider(x,(visit.backZ+visit.rampZ)/2,.24,wallDepth,ACCESS_BASE,visit.head));
  for(let i=0;i<5;i++){
   const z=99-i*6.7;
   batch.add(.065,1.62,3.8,x-side*.13,ACCESS_BASE+1.61,z,dark);
   batch.add(.044,.05,3.65,x-side*.166,ACCESS_BASE+.85,z,red);
   const yaw=side<0?Math.PI/2:-Math.PI/2;
   atlas.add(root,i%2?'草坪与看台':'球场参观',i%2?'SPIELFELD · TRIBÜNEN':'ARENA TOUR',3.35,.75,x-side*.17,ACCESS_BASE+1.65,z,yaw,{bg:'#293943',accent:'#ae2740'});
  }
 }
 batch.add(clear+.65,.85,.78,visit.x,ACCESS_BASE+4.05,visit.entryZ+.15,red);
 atlas.add(root,'球场参观入口','草坪 · 看台 · 球员通道',clear+.1,.73,visit.x,ACCESS_BASE+4.05,visit.entryZ+.56,0,{bg:'#b41b36'});
 atlas.add(root,'↑ 向前进入球场','VISITOR PASSAGE · PITCH',clear-.6,.62,visit.x,ACCESS_BASE+2.85,98,0,{bg:'#9b6c20'});
 atlas.add(root,'返回接待大厅 ↑','LOBBY · SOUTH ENTRANCE',clear-.4,.62,visit.x,ACCESS_BASE+2.8,102.8,Math.PI,{bg:'#366b58'});
 for(let i=0;i<7;i++){const z=102-i*5.3;roofBatch.add(.16,.035,3.3,visit.x-2.65,visit.head-.19,z,glow);roofBatch.add(.16,.035,3.3,visit.x+2.65,visit.head-.19,z,glow);}
 const passageLights=[];for(const z of[99,85,71]){const light=new THREE.PointLight(0xffe9d2,32,17,1.7);light.position.set(visit.x,visit.head-.35,z);root.add(light);passageLights.push(light);}
 for(let i=0;i<visit.steps;i++){
  const d=(visit.rampZ-visit.exitZ)/visit.steps,y=ACCESS_BASE+(i+1)*(-ACCESS_BASE)/visit.steps,z=visit.rampZ-(i+.5)*d;
  batch.add(clear,.23,d+.015,visit.x,y-.115,z,column);batch.add(clear-.12,.015,.04,visit.x,y+.013,z-d*.43,pale);
  for(const side of[-1,1]){batch.add(.18,1.08,d+.02,visit.x+side*(clear/2+.12),y+.54,z,wall);if(i%4===0)batch.add(.04,.98,.04,visit.x+side*(clear/2-.08),y+.49,z,metal);}
 }
 for(const side of[-1,1]){beam(root,v(visit.x+side*(clear/2-.08),ACCESS_BASE+1.05,visit.rampZ),v(visit.x+side*(clear/2-.08),1.05,visit.exitZ),.035,metal);colliders.push(orientedCollider(visit.x+side*(clear/2+.1),(visit.rampZ+visit.exitZ)/2,.18,visit.rampZ-visit.exitZ,ACCESS_BASE,1.1));}
 // An overhead sign identifies the same staircase from the field and the tunnel.
 // The supports stay on the sidewalls and the panel sits above the walking space.
 const stairWayfinding=new THREE.Group();stairWayfinding.name='Visitor stair wayfinding';
 const returnZ=visit.exitZ+1.1,returnY=2.75,returnWidth=2.9;
 batch.add(clear+.3,.075,.09,visit.x,returnY+.27,returnZ,metal);
 batch.add(returnWidth+.08,.54,.12,visit.x,returnY,returnZ,dark);
 for(const side of[-1,1]){
  batch.add(.095,2.47,.095,visit.x+side*(clear/2+.12),returnY-1.0,returnZ,metal);
 }
 routeSigns.add(stairWayfinding,'接待大厅 ↓','SÜD · SOUTH LOBBY',returnWidth,.49,visit.x,returnY,returnZ-.066,Math.PI,{bg:lobbyColor,accent:lobbyColor});
 routeSigns.add(stairWayfinding,'草坪与看台 ↑','SPIELFELD · PITCH',returnWidth,.49,visit.x,returnY,returnZ+.066,0,{bg:fieldColor,accent:fieldColor});
 const lintelY=visit.head-.42,lintelZ=visit.rampZ+.05;
 batch.add(clear-.66,.55,.14,visit.x,lintelY,lintelZ,dark);
 routeSigns.add(stairWayfinding,'返回接待大厅 ↑','SÜD · SOUTH LOBBY',clear-.8,.51,visit.x,lintelY,lintelZ-.075,Math.PI,{bg:lobbyColor,accent:lobbyColor});
 routeSigns.add(stairWayfinding,'草坪与看台 ↑','SPIELFELD · PITCH',clear-.8,.51,visit.x,lintelY,lintelZ+.075,0,{bg:fieldColor,accent:fieldColor});
 routeSigns.finish(stairWayfinding);
 finishReception(root,batch,atlas,{floorY:ACCESS_BASE,pale,red,metal,dark});colliders.push(orientedCollider(4,110,.74,.62,ACCESS_BASE,ACCESS_BASE+1.8));
 atlas.add(root,'↑ 室内公共楼梯','公共大厅 · 商店 · 展厅 · 包厢 · 看台',6.4,.9,95.8,.8,10,0,{bg:'#996e24'});
 batch.flush();roofBatch.flush();atlas.finish(root);compactStaticMeshes(root,[roof]);compactStaticMeshes(roof);
 const setMobileView=buildMobileArcadeBatches([root,roof]);
 root.add(junctionSigns,stairWayfinding);
 const floorLight=buildConcourseLightSpill(root,ceilingFixtures);

 function decorateConcourse(g){
  const b=new Batches(g);
  // Mount the signs at the actual gallery opening. The blade can also be
  // read from either direction when walking parallel to the concourse wall.
  const museum=roomSpecs.museum,doorX=museum.x+museum.w/2,signY=museum.y+3.47;
  b.add(.15,.53,2.36,doorX+.13,signY,museum.z,red);
  atlas.add(g,'FC BAYERN MUSEUM','荣誉展厅',2.26,.43,doorX+.208,signY,museum.z,Math.PI/2,{bg:'#922237',accent:'#eed1a0'});
  const bladeX=doorX+.55,bladeY=museum.y+3.33,bladeZ=museum.z-1.56;
  b.add(.93,.39,.09,bladeX,bladeY,bladeZ,edge);
  atlas.add(g,'MUSEUM','荣誉展厅',.87,.34,bladeX,bladeY,bladeZ+.046,0,{bg:'#243039',accent:'#eed1a0'});
  atlas.add(g,'MUSEUM','荣誉展厅',.87,.34,bladeX,bladeY,bladeZ-.046,Math.PI,{bg:'#243039',accent:'#eed1a0'});
  for(const [a,bb]of[[85,103],[105,122]])for(const frame of perimeterFrames(a,bb,256)){if(publicWallOpening(frame.x,frame.z))continue;colliders.push(orientedCollider(frame.x,frame.z,frame.spacing+.12,.18,12.2,16.8,frame.yaw));}
  mesh(ringGeometry(85.2,103.2,85.5,103.5,12.24),red,g);
  mesh(ringGeometry(91,109,91.3,109.3,12.235),edge,g);
  for(const frame of perimeterFrames(92,110,48)){
   const n=frame.normal;
   b.add(frame.spacing+.05,.07,.07,frame.x-n.x*5,16.35,frame.z-n.z*5,red,frame.yaw);
   b.add(4.8,.18,.45,frame.x,16.55,frame.z,metal,frame.yaw);
   b.add(.09,.09,6.5,frame.x+n.x*2,16.42,frame.z+n.z*2,metal,frame.yaw);
   if(frame.index%2===0)b.add(.045,.008,14,frame.x,12.215,frame.z,edge,frame.yaw);
  }
  for(let i=0;i<32;i++){
   const t=(i+.5)/32*TAU,p=perimeterPoint(100,116,t),n=perimeterNormal(100,116,t),yaw=Math.atan2(n.x,n.z)+Math.PI,cp=perimeterPoint(89,107,t);
   atlas.add(g,['FAN-SHOP','PAULANER','ARENA BISTRO','BREZN · SNACKS'][i%4],'',5.7,.48,p.x-n.x*1.26,15.3,p.z-n.z*1.26,yaw,{bg:'#af1934'});
   atlas.add(g,'GETRÄNKE · SPEISEN','',3,.6,p.x+n.x*1.14,14.45,p.z+n.z*1.14,yaw,{bg:'#26343e'});
   atlas.add(g,i%3===0?'WC →':i%3===1?'BLOCK '+(201+i)+' →':'AUSGANG ↓','',4.4,.6,cp.x,15.6,cp.z,yaw,{bg:i%3===2?'#286a52':'#414a50'});
  }
  for(const frame of perimeterFrames(85.2,103.2,16)){
   const n=frame.normal,x=frame.x+n.x*.16,z=frame.z+n.z*.16;
   if(roomFootprint(x,z,.45)||(z<-98&&Math.abs(x)<2.5))continue;
   atlas.add(g,'SERVICE','PERSONAL',2.0,.46,x+n.x*.09,14.9,z+n.z*.09,frame.yaw,{bg:'#485e68'});
   const px=x+4.5*n.z,pz=z-4.5*n.x;b.add(2.6,2.1,.08,px,14.1,pz,red,frame.yaw);
   atlas.add(g,frame.index%2?'MIA SAN MIA':'ALLIANZ ARENA',frame.index%2?'FC BAYERN MÜNCHEN':'WILLKOMMEN IM STADION',2.4,1.9,px+n.x*.06,14.1,pz+n.z*.06,frame.yaw,{bg:'#a91c35',accent:'#f1dfbe'});
  }
  for(const stair of accessStairs){const p=perimeterPoint(85.25,103.25,stair.t);atlas.add(g,'← BLOCK 201–248 →','WC · BISTRO · FAN-SHOP',6.4,.9,p.x+stair.nx*.14,15.65,p.z+stair.nz*.14,stair.yaw,{bg:'#a81732'});}
  for(const frame of perimeterFrames(94,111,32)){
   const i=frame.index,n=frame.normal;
   const x=frame.x-n.x*3.3,z=frame.z-n.z*3.3;
   atlas.add(g,i%2?'SPEISEN':'GETRÄNKE',i%2?'BREZN  ·  BRATWURST':'KAFFEE  ·  WASSER',2.1,1.2,x,14.8,z,frame.yaw+Math.PI,{bg:'#e1ddc8',fg:'#273c44'});
   if(i%4===0){b.add(.7,1.05,.7,x,12.725,z,edge);atlas.add(g,'RECYCLING','PAPIER / REST',.55,.45,x-n.x*.37,13.0,z-n.z*.37,frame.yaw+Math.PI,{bg:'#3a6760'});}
   if(i%4===2){const p=perimeterPoint(87,105,frame.t);b.add(2.5,.14,.7,p.x,12.75,p.z,wood,frame.yaw);for(const side of[-1,1])b.add(.1,.5,.58,p.x+side*.9*n.z,12.45,p.z-side*.9*n.x,metal,frame.yaw);}
  }
  for(const stair of accessStairs)atlas.add(g,stair.id+' · AUSGANG','ESPLANADE ↓',4,.7,stair.topX-stair.nx,15.6,stair.topZ-stair.nz,stair.yaw+Math.PI,{bg:'#356b55'});
  b.flush();atlas.finish(g);
 }
 const visibilityChanged=positionStateChanged();
 function update(position,privateEnclosed=false){
  if(!visibilityChanged(position,lightingNight))return;
  const nearby=position.y<9&&((Math.abs(position.x)/122)**2.8+(Math.abs(position.z)/140)**2.8<1.2);
  for(const light of lamps)light.visible=lightingNight&&nearby&&light.position.distanceTo(position)<32;
 }
 return{root,roof,colliders,decorateConcourse,update,setMobileView,night(on){lightingNight=on;floorLight.material.opacity=on?.23:.15;glow.color.set(on?0xffe0ad:0xfff3dd);lamps.forEach(l=>l.intensity=on?68:28);},setRoof(on){roof.visible=floorLight.visible=on;},stats:{entranceBays:66,accessStairs:8,sharedSignTextures:1}};
}
