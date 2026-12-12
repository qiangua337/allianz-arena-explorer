import {surfaceMaps} from './visual-assets.js';
import {THREE,canvasTexture,mat,mesh,seeded,superpoint,TAU} from './kit.js';
import {architecturalMaterials} from './surface-finishes.js';
import {esplanadeHeight} from './access-layout.js';

export function landscapeMaterials(){
 const random=seeded(7391),make=(base,grass)=>{const texture=canvasTexture(512,512,c=>{c.fillStyle=base;c.fillRect(0,0,512,512);
  if(grass)for(let i=0;i<95;i++){const x=random()*512,y=random()*512,r=12+random()*62,g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,i%2?'#aeae6720':'#1f382020');g.addColorStop(1,'#00000000');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);}
  for(let i=0;i<22000;i++){const x=random()*512,y=random()*512;c.fillStyle=i%2?'#e8e9c71c':'#17221b20';c.fillRect(x,y,grass?.5:1,grass?1+random()*3:1);}
 });texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.channel=1;texture.repeat.setScalar(grass?1/8:1/5);texture.anisotropy=4;return texture;};
 const grass=make('#708052',true),asphalt=make('#4b5050',false);
 return{concrete:architecturalMaterials().stone,grass:mat(0xffffff,{map:grass,bumpMap:grass,bumpScale:.025,roughness:1,...surfaceMaps('grass',{channel:1,repeat:[.22,.22],strength:.22})}),road:mat(0xffffff,{map:asphalt,bumpMap:asphalt,bumpScale:.012,roughness:.96}),path:mat(0xd5d0c2,{map:asphalt,roughness:.93,vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})};
}

function addStripIndices(index,row,column,columns){
 if(row&&column){
  const v=row*columns+column;
  index.push(v-columns,v-columns-1,v-1,v-columns,v-1,v);
 }
}

function coloredSurface(position,color,index=null){
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
 if(index)geometry.setIndex(index);
 geometry.computeVertexNormals();
 return geometry;
}

export function landscapePathGeometry(points,width,elevation){
 const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,0,z)));
 const segments=Math.max(8,Math.ceil(curve.getLength()/4)),position=[],color=[],index=[];
 const bands=[[-width/2,.91],[-width/2+.22,1.34],[-width/2+.42,1.18],[width/2-.42,1.18],[width/2-.22,1.34],[width/2,.91]];
 for(let row=0;row<=segments;row++){
  const fraction=row/segments,point=curve.getPointAt(fraction),tangent=curve.getTangentAt(fraction);
  bands.forEach(([offset,tint],column)=>{
   const x=point.x+tangent.z*offset,z=point.z-tangent.x*offset;
   position.push(x,elevation(z)+.058,z);
   color.push(tint,tint,tint);
   addStripIndices(index,row,column,bands.length);
  });
 }
 return coloredSurface(position,color,index);
}

// The service loop is a flat, eight-metre carriageway. Paint its edge
// lines and gravel shoulders into the road so distant views do not shimmer.
export function serviceLoopGeometry(){
 const position=[],color=[],index=[],segments=144;
 const profile=[[-4.5,1.6],[-4,2.7],[-3.93,1.12],[-3.57,1.12],[-3.54,10],[-3.39,10],[-3.36,1.12],
  [3.36,1.12],[3.39,10],[3.54,10],[3.57,1.12],[3.93,1.12],[4,2.7],[4.5,1.6]];
 for(let row=0;row<=segments;row++){
  const angle=row/segments*TAU;
  for(const [column,[offset,tint]] of profile.entries()){
   const p=superpoint(157+offset,180+offset,angle,2.8);
   position.push(p.x,-11.68,p.z);
   color.push(tint,tint,tint);
   addStripIndices(index,row,column,profile.length);
  }
 }
 return coloredSurface(position,color,index);
}

const landingSections=[[161,51],[170,53],[182,54],[190,53],[196,43],[203,21],[213,9.5],[222,6.8]];
const arrivalGrade=(z,elevation)=>elevation(z)+.08;

export function buildSouthPromenade(root,elevation,stone){
 const surface=stone.clone();
 const random=seeded(531),paving=canvasTexture(512,512,(ctx,w,h)=>{
  ctx.fillStyle='#858783';
  ctx.fillRect(0,0,w,h);
  const width=256,height=128,colors=['#aeb1ac','#b5b6af','#b1b2ab','#acafa9'];
  for(let row=0;row<4;row++)for(let column=-1;column<2;column++){
   const x=column*width+(row%2)*width/2,y=row*height;
   const tint=(row*3+(column+2)%2)%colors.length;
   ctx.fillStyle=colors[tint];
   ctx.fillRect(x+1,y+1,width-1.5,height-1.5);
   ctx.fillStyle='#e7ebe54a';
   ctx.fillRect(x+1,y+1,width-2,1);
  }
  for(let i=0;i<12000;i++){
   ctx.fillStyle=i%2?'#fffceb15':'#343d3212';
   ctx.fillRect(random()*w,random()*h,.5+random()*1.6,.5+random()*1.6);
  }
 });
 paving.wrapS=paving.wrapT=THREE.RepeatWrapping;
 paving.repeat.setScalar(1/4.8);
 paving.channel=1;
 paving.anisotropy=4;
 surface.map=paving;
 surface.bumpMap=paving;
 surface.bumpScale=.007;
 surface.polygonOffset=true;
 surface.polygonOffsetFactor=-1;
 surface.polygonOffsetUnits=-2;
 surface.vertexColors=true;

 // A radial tint gives the stadium overhang depth with shadows disabled.
 const position=[],tints=[],index=[],segments=160;
 const rings=[[119,137,.79],[126,144,.91],[134,152,1],[149.7,167.7,.94],[151,169,.82]];
 for(const [row,[a,b,tint]] of rings.entries())for(let i=0;i<=segments;i++){
  const angle=i/segments*TAU,p=superpoint(a,b,angle,2.8);
  position.push(p.x,-2.985,p.z);
  const brightness=tint*(.985+.015*Math.cos(angle*11)+.012*Math.sin(angle*27));
  tints.push(brightness,brightness,brightness);
  if(row&&i){
   const outer=row*(segments+1)+i,inner=outer-segments-1;
   index.push(inner-1,outer,outer-1,inner-1,inner,outer);
  }
 }
 mesh(coloredSurface(position,tints,index),surface,root).name='Jointed perimeter paving and recessed stadium base';

 const landing=[],landingColors=[],landingIndices=[];
 let row=0;
 for(let section=1;section<landingSections.length;section++){
  const [startZ,startWidth]=landingSections[section-1],[endZ,endWidth]=landingSections[section];
  const divisions=Math.ceil((endZ-startZ)/1.25);
  for(let i=section===1?0:1;i<=divisions;i++,row++){
   const t=i/divisions,z=THREE.MathUtils.lerp(startZ,endZ,t),width=THREE.MathUtils.lerp(startWidth,endWidth,t*t*(3-2*t));
   // A broad umbra under the roof with a soft transition at each edge.
   const canopyShade=.64+.36*THREE.MathUtils.smoothstep(Math.abs(z-178),4,9);
   const lane=Math.min(6.4,width*.83);
   // Flush stone borders line up with the central pair of ticket readers.
   // Tint the paving itself so stripes neither float nor flicker on the slope.
   const edge=[[2.63,1.06],[2.65,1.42],[2.70,1.42],[2.72,.41],[2.88,.41],[2.90,1.01],
    [lane-.17,1.01],[lane,.82],[lane+.18,.95],[width-.19,.93],[width,.81]];
   const columns=edge.length*2;
   for(let column=0;column<columns;column++){
    const left=column<edge.length,[offset,tint]=edge[left?edge.length-column-1:column-edge.length];
    const x=left?-offset:offset;
    landing.push(x,arrivalGrade(z,elevation),z);
    const brightness=tint*canopyShade;
    landingColors.push(brightness,brightness,brightness);
    addStripIndices(landingIndices,row,column,columns);
   }
  }
 }
 mesh(coloredSurface(landing,landingColors,landingIndices),surface,root).name='South forecourt and sloping entrance apron';

 // The slot drains follow the grade without creating a raised obstacle.
 const gratePoints=[];
 for(const [z,length] of [[170,48],[188.5,48],[212,8.5]]){
  for(const side of [-1,1])for(let slit=0;slit<3;slit++){
   const from=z+slit*.037,to=from+.014,xa=Math.min(.19*side,length*side),xb=Math.max(.19*side,length*side);
   const y0=arrivalGrade(from,elevation)+.009,y1=arrivalGrade(to,elevation)+.009;
   gratePoints.push(xb,y0,from,xa,y0,from,xb,y1,to,xb,y1,to,xa,y0,from,xa,y1,to);
  }
 }
 const drains=new THREE.BufferGeometry();
 drains.setAttribute('position',new THREE.Float32BufferAttribute(gratePoints,3));
 drains.computeVertexNormals();
 mesh(drains,mat(0x414a4a,{roughness:.88}),root).name='Flush transverse drainage grates';
}

export function buildSouthMarginalPlanting(root,elevation){
 const material=mat(0xe1ebd1,{vertexColors:true,roughness:1,side:THREE.DoubleSide,envMapIntensity:.12});
 const random=seeded(18317),position=[],colors=[];
 const palette=[new THREE.Color(0x617849),new THREE.Color(0x9a995f),new THREE.Color(0x526c48)];
 for(const side of [-1,1])for(let i=0;i<145;i++){
  const z=215+random()*20,x=side*(12.25+random()*12),y=elevation(z)+.015;
  const tint=palette[Math.floor(random()*palette.length)],height=.13+random()*.31;
  for(let blade=0;blade<3;blade++){
   const angle=random()*TAU,sin=Math.sin(angle),cos=Math.cos(angle),width=.025+random()*.038,lean=.14+random()*.10;
   position.push(x-cos*width,y,z-sin*width,x+cos*width,y,z+sin*width,x+sin*lean,y+height*(.75+random()*.25),z-cos*lean);
   colors.push(tint.r*.53,tint.g*.53,tint.b*.53,tint.r*.59,tint.g*.59,tint.b*.59,tint.r,tint.g,tint.b);
  }
 }
 mesh(coloredSurface(position,colors),material,root).name='Low grasses on the south approach margins';
}

// Static spill on the paving uses one instanced draw for every lamp. No
// additional real-time lights or full-screen bloom are needed on mobile.
export function buildNightGroundSpill(root,lampPositions){
 const glow=canvasTexture(128,128,c=>{const g=c.createRadialGradient(64,64,3,64,64,64);g.addColorStop(0,'#fff4d2b0');g.addColorStop(.4,'#ffe2b14a');g.addColorStop(1,'#ffe2b100');c.fillStyle=g;c.fillRect(0,0,128,128);});
 const material=new THREE.MeshBasicMaterial({map:glow,color:0xffe2b5,transparent:true,opacity:.26,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const pools=new THREE.InstancedMesh(new THREE.PlaneGeometry(9,12),material,lampPositions.length),dummy=new THREE.Object3D();
 lampPositions.forEach((p,i)=>{
  const grade=p.y<-3.01?(esplanadeHeight(p.z-1)-esplanadeHeight(p.z+1))/2:0;
  dummy.position.copy(p);dummy.position.y+=.085;dummy.rotation.set(-Math.PI/2+Math.atan(grade),0,0);
  dummy.updateMatrix();pools.setMatrixAt(i,dummy.matrix);
 });
 pools.computeBoundingSphere();pools.name='Baked esplanade light pools';pools.renderOrder=2;root.add(pools);
 const points=[],colors=[],index=[],rings=[[115,131,0],[122,138,.7],[136,152,.16],[148,165,0]],segments=128;
 const facade=new THREE.Color(0xed2446),canopy=new THREE.Color(0xffe1b4);
 rings.forEach(([a,b,alpha],r)=>{for(let i=0;i<=segments;i++){const p=superpoint(a,b,i/segments*TAU,2.8);points.push(p.x,-2.965,p.z);colors.push(facade.r,facade.g,facade.b,alpha);if(r&&i){const k=r*(segments+1)+i,j=k-(segments+1);index.push(j-1,k-1,j,j,k-1,k);}}});
 // Soft pools under the canopy fixtures share the facade spill's draw.
 const first=points.length/3;
 const across=[[-9,0],[-6,.25],[-3,.8],[3,.8],[6,.25],[9,0]];
 const along=[[169,0],[172,.32],[174.3,.80],[177.8,.37],[181.4,.83],[184,.37],[187,0]];
 for(const [bay,x] of [-40,-20,0,20,40].entries()){
  for(const [row,[z,intensity]] of along.entries())for(const [column,[offset,falloff]] of across.entries()){
   points.push(x+offset,arrivalGrade(z,esplanadeHeight)+.027,z);
   colors.push(canopy.r,canopy.g,canopy.b,intensity*falloff);
   if(row&&column){
    const v=first+(bay*along.length+row)*across.length+column,above=v-across.length;
    index.push(above,above-1,v-1,above,v-1,v);
   }
  }
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));g.setIndex(index);g.computeVertexNormals();
 const wash=mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.25,depthWrite:false,toneMapped:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}),root);wash.name='Facade and canopy spill on the perimeter paving';wash.renderOrder=2;
 return{objects:[pools,wash],setNight(value){pools.visible=wash.visible=value;}};
}
