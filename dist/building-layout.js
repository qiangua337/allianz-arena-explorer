// Shared by the visible building, walking floors and route graph. Metres.
// These connections are an explorable interpretation, not a surveyed plan.
import {serviceRoomAt,serviceDoorOpening} from './service-layout.js';
import {perimeterPoint} from './access-layout.js';
export const roomSpecs={homeRoom:{x:-82,z:0,y:-2.7,w:19,d:20},guestRoom:{x:-82,z:28,y:-2.7,w:19,d:18},press:{x:-82,z:-31,y:-2.7,w:21,d:18},lounge:{x:90,z:0,y:23.6,w:10,d:28},museum:{x:-96,z:58,y:12,w:15,d:25},store:{x:0,z:118,y:12.2,w:29,d:14}};
export const roomAt=position=>Object.entries(roomSpecs).find(([,s])=>Math.abs(position.y-s.y)<1.2&&Math.abs(position.x-s.x)<s.w/2-.12&&Math.abs(position.z-s.z)<s.d/2-.12)?.[0];
export const core={left:100,right:103,width:2.45,start:-8,front:-13,minX:98.45,maxX:104.55};
export const coreLevels=[-2.9,12.2,23.6,40];
export const seatingTiers=[{a:43,b:61,y:.7,rows:30,depth:.76,angle:24},{a:66,b:84,y:13.2,rows:24,depth:.76,angle:30},{a:85,b:103,y:27.1,rows:26,depth:.73,angle:34}];
export const upperAisleIndex=47;
const upperTier=seatingTiers[2],upperAisleAngle=upperAisleIndex/48*Math.PI*2;
const upperRise=upperTier.depth*Math.tan(upperTier.angle*Math.PI/180);
const upperAisleRows=Array.from({length:upperTier.rows},(_,row)=>({
 ...perimeterPoint(upperTier.a+row*upperTier.depth+.25,upperTier.b+row*upperTier.depth+.25,upperAisleAngle,3.35),y:upperTier.y+row*upperRise
}));
export const upperAislePoint=row=>upperAisleRows[row];
const upperLandingHeight=upperAislePoint(23).y;
export const upperTierThreshold={x:102.75,z:-36.5,top:40,bottom:upperLandingHeight+.22,steps:6,depth:.24,width:2.3};
export const upperThresholdLanding={x0:100.93,x1:101.31,z0:-37.65,z1:-34.94,y:upperLandingHeight};
export const upperAisleEntry={x:101.2,y:upperThresholdLanding.y,z:-35.53};
export const upperThresholdFoot={x:upperAisleEntry.x,y:upperThresholdLanding.y,z:upperTierThreshold.z};
const inThresholdLanding=(x,z,padding=0)=>x>upperThresholdLanding.x0-padding&&x<upperThresholdLanding.x1+padding&&z>upperThresholdLanding.z0-padding&&z<upperThresholdLanding.z1+padding;
const shellUnit=perimeterPoint(upperTier.a,upperTier.b,upperAisleAngle,3.35);
const shellNext=perimeterPoint(upperTier.a,upperTier.b,upperAisleAngle+.0001,3.35);
const upperAisleYaw=Math.atan2(shellNext.z-shellUnit.z,shellUnit.x-shellNext.x);
const aisleSine=Math.sin(upperAisleYaw),aisleCosine=Math.cos(upperAisleYaw);
export function upperAisleSeatClearance(x,z,row){
 const p=upperAislePoint(row);
 if(Math.abs(x-p.x)<1.1&&Math.abs((x-p.x)*aisleCosine-(z-p.z)*aisleSine)<.86)return true;
 return row>=22&&inThresholdLanding(x,z,.36);
}
export function upperAisleTreadHeight(x,z,feetY){
 const row=Math.round((feetY-upperTier.y)/upperRise),p=upperAislePoint(row);
 if(inThresholdLanding(x,z)&&Math.abs(upperThresholdLanding.y-feetY)<.045)return upperThresholdLanding.y;
 if(!p||row>22||Math.abs(p.y-feetY)>.045||Math.abs(x-p.x)>.66||Math.abs(z-p.z)>.66)return null;
 const localX=(x-p.x)*aisleCosine-(z-p.z)*aisleSine;
 const localZ=(x-p.x)*aisleSine+(z-p.z)*aisleCosine;
 if(Math.abs(localX)>.525||Math.abs(localZ)>(upperTier.depth+.1)/2)return null;
 const edge=upperTier.depth/2-.03;
 return p.y+(Math.abs(localX)<.48&&Math.abs(localZ+edge)<.0175?.099:.085);
}
// The enclosed gallery turns twice between the stairs and the open stand.
// Shared by the gallery walls and their visibility boundaries.
export const upperGalleryRooms={
 front:{minX:100.25,maxX:102.75,minZ:-16.75,maxZ:-12},
 cross:{minX:100.25,maxX:107.25,minZ:-16.75,maxZ:-14.25},
 aisle:{minX:104.75,maxX:107.25,minZ:-37.75,maxZ:-14.25},
 bridge:{minX:102.75,maxX:107.25,minZ:-37.75,maxZ:-35.25}
};
export function inUpperSeatReveal({x,y,z}){
 const {bridge}=upperGalleryRooms,landing=upperThresholdLanding;
 return y>landing.y+.75&&y<upperTierThreshold.top+3.05&&
  x>=landing.x0-.2&&x<bridge.maxX&&z>bridge.minZ&&z<landing.z1+.3;
}
const upperGallerySpans=Object.values(upperGalleryRooms);
export function onUpperGalleryFloor({x,y,z}){
 return Math.abs(y-coreLevels.at(-1))<.35&&upperGallerySpans.some(room=>
  x>=room.minX&&x<=room.maxX&&z>=room.minZ&&z<=room.maxZ);
}
export const coreFlights=[];
for(let i=0;i<coreLevels.length-1;i++){
 const bottom=coreLevels[i],top=coreLevels[i+1],steps=Math.ceil((top-bottom)/.36),run=steps*.34,middle=(top+bottom)/2;
 coreFlights.push({id:`core${i}a`,x:core.left,z:core.start,dir:1,base:bottom,top:middle,steps,run,width:core.width,level:i});
 coreFlights.push({id:`core${i}b`,x:core.right,z:core.start+run,dir:-1,base:middle,top,steps,run,width:core.width,level:i});
}
export const platforms=coreLevels.map((y,i)=>({id:'landing'+i,x:101.5,z:-10.5,y,w:6.1,d:5}));
for(let i=0;i<3;i++){const f=coreFlights[i*2];platforms.push({id:'turn'+i,x:101.5,z:f.z+f.run+1.05,y:f.top,w:6.1,d:2.1});}
platforms.push({id:'middleGalleryTurn',x:101.5,z:-30.1,y:23.6,w:2.5,d:2.5},{id:'upperGalleryTurn',x:106,z:-36.5,y:40,w:2.5,d:2.5},{id:'upperGalleryFrontTurn',x:101.5,z:-15.5,y:40,w:2.5,d:2.5},{id:'upperGalleryOuterTurn',x:106,z:-15.5,y:40,w:2.5,d:2.5});
export const bridges=[
 {id:'loungeBridge',a:[101.5,23.6,-10.5],b:[95,23.6,-10.5],width:2.6},
 {id:'middleGallery',a:[101.5,23.6,-11.5],b:[101.5,23.6,-30.1],width:2.5},
 {id:'middleBridge',a:[101.5,23.6,-30.1],b:[82.55,23.6,-30.1],width:2.5},
 {id:'upperGalleryFront',a:[101.5,40,-11.5],b:[101.5,40,-15.5],width:2.5},
 {id:'upperGalleryCross',a:[101.5,40,-15.5],b:[106,40,-15.5],width:2.5},
 {id:'upperGallery',a:[106,40,-15.5],b:[106,40,-36.5],width:2.5},
 {id:'upperBridge',a:[106,40,-36.5],b:[102.75,40,-36.5],width:2.5},
 {id:'lowerPassage',a:[0,12.2,-104],b:[0,10.512,-83.2],width:3}
];
export function onBridge(x,z,b,margin=0){const dx=b.b[0]-b.a[0],dz=b.b[2]-b.a[2],d=dx*dx+dz*dz,t=((x-b.a[0])*dx+(z-b.a[2])*dz)/(d||1);return t>=-.03&&t<=1.03&&Math.abs((x-b.a[0])*dz-(z-b.a[2])*dx)/Math.sqrt(d||1)<b.width/2+margin?t:null;}
export function inCoreShaft(x,z,margin=0){return x>core.minX-margin&&x<core.maxX+margin&&z>core.start-.01&&z<10+margin;}
export function inEnclosedStairAccess({x,y,z}){
 if(x<82||x>107.3||z< -38||z>10.2||y<coreLevels[0]-.45||y>coreLevels.at(-1)+.45)return false;
 if(inCoreShaft(x,z)||onUpperGalleryFloor({x,y,z}))return true;
 if(platforms.some(p=>p.id.startsWith('landing')&&Math.abs(y-p.y)<.5&&
    Math.abs(x-p.x)<=p.w/2+.02&&Math.abs(z-p.z)<=p.d/2+.02))return true;
 const threshold=upperTierThreshold;
 if(x>=threshold.x-threshold.steps*threshold.depth&&x<=threshold.x+.02&&
    Math.abs(z-threshold.z)<threshold.width/2&&y>=threshold.bottom-.12)return true;
 return bridges.some(bridge=>{
  if(bridge.id!=='middleGallery'&&bridge.id!=='middleBridge'&&bridge.id!=='loungeBridge')return false;
  if(Math.abs(y-bridge.a[1])>=.5)return false;
  const t=onBridge(x,z,bridge);
  return t!==null&&(bridge.id!=='middleBridge'||t<.98);
 });
}
export function upperThresholdStairFloor(x,z){
 const {x:mouth,z:center,steps,depth,width,top,bottom}=upperTierThreshold,along=mouth-x;
 if(along<0||along>=steps*depth||Math.abs(z-center)>=width/2)return null;
 return top-(top-bottom)*Math.min(steps,Math.floor(along/depth)+1)/steps;
}
export function buildingFloors(x,z){const out=[];if(serviceRoomAt({x,y:12.2,z}))out.push(12.2);
 const threshold=upperThresholdStairFloor(x,z);if(threshold!==null)out.push(threshold);
 if(inThresholdLanding(x,z))out.push(upperThresholdLanding.y);
 for(const p of platforms)if(Math.abs(x-p.x)<p.w/2&&Math.abs(z-p.z)<p.d/2+.01)out.push(p.y);
 for(const f of coreFlights){const a=(z-f.z)*f.dir;if(Math.abs(x-f.x)<f.width/2&&a>=-.01&&a<=f.run+.01)out.push(f.base+(f.top-f.base)*Math.min(f.steps,Math.max(1,Math.floor(a/.34)+1))/f.steps);}
 for(const b of bridges){const t=onBridge(x,z,b);if(t!==null)out.push(b.a[1]+(b.b[1]-b.a[1])*Math.max(0,Math.min(1,t)));}return out;
}
export function roomFootprint(x,z,margin=0){return ['museum','store'].some(id=>{const s=roomSpecs[id];return Math.abs(x-s.x)<s.w/2+margin&&Math.abs(z-s.z)<s.d/2+margin;});}
export const publicWallOpening=(x,z)=>roomFootprint(x,z,.45)||(z<-98&&Math.abs(x)<2.5)||serviceDoorOpening(x,z);
export const clearCore=(x,z)=>x>94&&Math.abs(z)<24;
export const tierEntryOpening=(x,z,tier,row)=>tier===0&&row>=27&&Math.abs(x)<1.8&&z<-78||tier===1&&row>=21&&x>79&&Math.abs(z+30.1)<1.8||tier===2&&row>=24&&x>99&&z>-38.5&&z<-12;
