import {THREE,canvasTexture} from './kit.js';
import {playerLikeness} from './football-likeness.js';
import {rosterHeadProfile,paintRosterBeard,paintRosterHair} from './football-roster-heads.js';
import {paintKaneHair,paintKaneEyes} from './football-likeness-kane.js';
import {paintMusialaHair} from './football-likeness-musiala.js';
import {drawKitLegPanel} from './football-kit-fit.js';
export const faceTextureWindow=[.60,.15,1,.87];
export const athleteAtlasCells={face:[0,0,.34,.5],skin:[.34,0,.16,.5],hands:[.34,0,.16,.5],wrists:[.34,0,.16,.5],keeperWrists:[.34,0,.16,.5],shirt:[.5,0,.5,.5],shorts:[0,.5,.25,.25],socks:[.25,.5,.25,.25],bootL:[.5,.5,.25,.25],bootR:[.5,.5,.25,.25],eyes:[.75,.5,.25,.25],eyebrows:[0,.75,.25,.25],short02:[.25,.75,.5,.25],crop:[.25,.75,.5,.25],gloves:[.75,.75,.25,.25],gloveCuffs:[.75,.75,.25,.25]};
const cells=athleteAtlasCells;
export function atlasGeometry(geometries,hair,{keeper=false}={}){
 const parts=Object.entries(geometries).filter(([name])=>(!['short02','crop'].includes(name)||name===hair)&&(!['gloves','gloveCuffs','keeperWrists'].includes(name)||keeper)&&(!['hands','wrists'].includes(name)||!keeper)),total=parts.reduce((sum,[,g])=>sum+g.attributes.position.count,0),result=new THREE.BufferGeometry(),ranges={};
 for(const[name,size]of Object.entries({position:3,normal:3,uv:2,skinIndex:4,skinWeight:4})){const out=name==='skinIndex'?new Uint16Array(total*size):new Float32Array(total*size);let offset=0;for(const[part,g]of parts){const source=g.attributes[name];for(let i=0;i<source.count;i++)for(let j=0;j<size;j++){let value=source.array[i*size+j];if(name==='uv'){if(part==='socks'||part==='shorts')value=((value%1)+1)%1;if(part==='face')value=(value-faceTextureWindow[j])/(faceTextureWindow[j+2]-faceTextureWindow[j]);const cell=cells[part];value=j===0?cell[0]+.002+value*(cell[2]-.004):1-cell[1]-cell[3]+.002+value*(cell[3]-.004);}out[(offset+i)*size+j]=value;}offset+=source.count;}result.setAttribute(name,new THREE.BufferAttribute(out,size));}
 const indices=[];let offset=0;for(const[part,g]of parts){ranges[part]={start:offset,count:g.attributes.position.count,indexStart:indices.length,indexCount:g.index.count};for(const i of g.index.array)indices.push(i+offset);offset+=g.attributes.position.count;}result.setIndex(indices);result.computeBoundingSphere();result.userData.parts=ranges;return result;
}
export function kitColors(d){
 const official=d.team==='official',staff=['coach','assistant','doctor','physio'].includes(d.role),away=d.team==='away';
 if(official||staff)return{shirt:official?'#77cbd1':'#27343c',shorts:'#222c31',ink:'#f4f1e8',socks:'#27343c'};
 if(d.keeper)return{shirt:away?'#9584b2':'#176f62',shorts:away?'#6b5f85':'#176f62',ink:'#f4f1e8',socks:'#dfdfd6'};
 return{
  shirt:d.kit?.shirt??(away?'#ebcc3d':'#bb1d32'),
  shorts:d.kit?.shorts??(away?'#222c31':'#ab182c'),
  ink:d.kit?.ink??(away?'#222c31':'#f4f1e8'),
  socks:d.kit?.socks??'#dfdfd6'
 };
}
export function drawBootTexture(c,w,h){
 c.save();c.scale(w/256,h/256);
 const upper=c.createLinearGradient(0,0,0,256);
 upper.addColorStop(0,'#d5ded9');upper.addColorStop(.45,'#eef1ea');upper.addColorStop(1,'#b1bfba');
 c.fillStyle=upper;c.fillRect(0,0,256,256);
 c.fillStyle='#293438';c.fillRect(0,0,20,256);c.fillRect(180,0,18,256);c.fillRect(202,0,39,256);
 c.fillStyle='#a7b6af';c.fillRect(241,0,15,256);
 // Both quarters rise at the heel. The tongue lies over the dorsal arch.
 c.fillStyle='#9eafa7';
 for(const direction of[-1,1]){
  c.beginPath();c.moveTo(99+direction*77,70);
  c.bezierCurveTo(99+direction*47,108,99+direction*37,162,99+direction*25,232);
  c.lineTo(99+direction*77,256);c.fill();
 }
 // The quarter panels follow the last, with punched ventilation behind the toe.
 c.strokeStyle='#6f8885';c.lineWidth=3;
 for(const direction of[-1,1]){
  c.beginPath();c.moveTo(99+direction*63,106);
  c.quadraticCurveTo(99+direction*49,153,99+direction*31,222);c.stroke();
  c.fillStyle='#526e69';
  for(let row=0;row<4;row++)for(let column=0;column<3;column++){
   c.beginPath();c.arc(99+direction*(36+column*5.5+row*1.8),99+row*10,1.05,0,Math.PI*2);c.fill();
  }
 }
 c.fillStyle='#bac9c3';c.beginPath();c.moveTo(87,103);c.lineTo(111,103);
 c.lineTo(124,204);c.lineTo(74,204);c.fill();
 c.fillStyle='#71817e';c.fillRect(20,232,158,24);
 c.strokeStyle='#fcfdf5';c.lineWidth=4.5;
 for(let y=114;y<=192;y+=13){
  const halfWidth=12+(y-114)*.11;
  c.beginPath();c.moveTo(99-halfWidth,y);c.lineTo(99+halfWidth,y+5);c.stroke();
 }
 c.strokeStyle='#a6b3ac';c.lineWidth=2;
 for(let y=34;y<=76;y+=14){c.beginPath();c.moveTo(56,y+8);c.bezierCurveTo(81,y,118,y,142,y+8);c.stroke();}
 c.restore();
}
// Original generic keeper equipment: latex palm, contrasting padded backhand
// panels and a broad wrist fastening. It occupies an unused atlas cell.
export function drawGloveTexture(c,w,h){
 c.save();c.scale(w/256,h/256);c.fillStyle='#f2f2e7';c.fillRect(0,0,256,256);
 c.fillStyle='#bbd780';c.beginPath();c.roundRect(37,97,56,73,12);c.fill();c.strokeStyle='#839d60';c.lineWidth=2;c.stroke();
 c.strokeStyle='#8ba466';c.lineWidth=2;for(const x of[48,61,74,85]){c.beginPath();c.moveTo(x,109);c.lineTo(x+2,150);c.stroke();}
 c.strokeStyle='#cad0c7';c.lineWidth=2;for(const x of[150,174,198,222]){c.beginPath();c.moveTo(x,22);c.lineTo(x+4,122);c.stroke();}c.beginPath();c.moveTo(145,163);c.bezierCurveTo(160,147,202,145,237,166);c.stroke();
 c.fillStyle='#c3ccc0';for(let y=137;y<202;y+=8)for(let x=142;x<244;x+=8){c.beginPath();c.arc(x,y,.65,0,Math.PI*2);c.fill();}
 c.fillStyle='#142932';c.fillRect(0,207,256,49);c.fillStyle='#99b66d';c.fillRect(7,219,242,19);c.strokeStyle='#e0e6d6';c.lineWidth=2;c.strokeRect(9,215,238,27);c.restore();
}
function drawLikenessHair(c,cell,id){
 c.translate(cell[0],cell[1]);c.scale(cell[2],cell[3]);
 if(id==='kane')paintKaneHair(c);
 else paintMusialaHair(c);
}

function paintSkin(c,cell,base,face){
 if(face){const[u0,v0,u1,v1]=faceTextureWindow;c.drawImage(base,u0*base.width,(1-v1)*base.height,(u1-u0)*base.width,(v1-v0)*base.height,...cell);}
 else c.drawImage(base,...cell);
}

export function characterAtlas(d,textures,jerseyTexture,size=1024){
 const colors=kitColors(d),id=playerLikeness(d),face=textures.likenessFaces?.[id]?.image,profile=rosterHeadProfile(d);
 const club=d.club?.id??(d.team==='away'?'dortmund':'bayern');
 const crest=club==='bayern'?textures.crest:club==='dortmund'?textures.awayCrest:null;
 const jersey=jerseyTexture(d,crest,colors);
 const texture=canvasTexture(size,size,c=>{c.scale(size,size);for(const[name,cell]of Object.entries(cells)){if(['bootR','crop','short02','hands','wrists','keeperWrists','gloveCuffs'].includes(name))continue;c.save();c.beginPath();c.rect(...cell);c.clip();const skin=name==='face'||name==='skin';c.fillStyle=skin?'#b29275':colors[name]||'#eee';if(name==='eyebrows')c.clearRect(...cell);else c.fillRect(...cell);
   if(name==='face'&&face)c.drawImage(face,...cell);
   else if(skin){
    const crop=name==='face',base=!id&&!profile&&d.dark?textures.dark.image:textures.light.image;
    paintSkin(c,cell,base,crop);
    const complexion=id==='musiala'?.56:profile?.complexion??0;
    if(complexion>0){c.globalAlpha=complexion;paintSkin(c,cell,textures.dark.image,crop);c.globalAlpha=1;}
    if(crop&&profile)paintRosterBeard(c,cell,profile);
   }else{
    const image=name==='shirt'?jersey.image:name==='eyes'?textures.eyes.image:name==='eyebrows'&&!face?textures.brows.image:name==='bootL'?textures.boot.image:null;
    if(image)c.drawImage(image,...cell);
    if(name==='shorts'||name==='socks')drawKitLegPanel(c,cell,name,colors);
   }
   if(name==='eyes'&&id){
    c.globalCompositeOperation='multiply';
    c.fillStyle=id==='kane'?'#d7cbc1':'#d2c7ba';c.fillRect(...cell);
    c.globalCompositeOperation='source-over';
    if(id==='kane')paintKaneEyes(c,cell);
   }
   if(name==='eyebrows'&&profile){
    c.globalCompositeOperation='source-atop';c.fillStyle=profile.hairColor;c.fillRect(...cell);
    c.globalCompositeOperation='destination-out';c.fillStyle='rgba(0,0,0,.14)';c.fillRect(...cell);
   }
   if(name==='eyebrows'&&id&&!face){
    c.globalCompositeOperation='source-atop';c.fillStyle=id==='kane'?'rgba(121,100,81,.76)':'rgba(73,56,43,.54)';c.fillRect(...cell);
    c.globalCompositeOperation='destination-out';c.fillStyle='rgba(0,0,0,.18)';c.fillRect(...cell);
   }
   if(name==='bootL'){c.globalCompositeOperation='multiply';c.fillStyle=new THREE.Color(d.boot||0xcac6bd).getStyle();c.fillRect(...cell);}if(name==='gloves'){c.translate(cell[0],cell[1]);drawGloveTexture(c,cell[2],cell[3]);}c.restore();}
  const cell=cells.short02;c.save();c.beginPath();c.rect(...cell);c.clip();c.clearRect(...cell);if(id)drawLikenessHair(c,cell,id);else if(profile){
    c.save();paintRosterHair(c,cell,profile);c.restore();
    if(profile.hair==='short02'&&profile.style!=='shaved'){c.globalCompositeOperation='destination-in';c.drawImage(textures.short02.image,...cell);}
   }else if(d.hair==='crop'&&!d.keeper){
    const tint=new THREE.Color(d.hairColor??0x726152).multiplyScalar(.21);
    paintRosterHair(c,cell,{style:'buzz',hair:'crop',hairColor:tint});
   }else if(d.hair==='crop'){c.fillStyle='#27231e';c.fillRect(...cell);}else{c.drawImage(textures.short02.image,...cell);c.globalCompositeOperation='multiply';c.fillStyle=new THREE.Color(d.hairColor||0x9a8476).getStyle();c.fillRect(...cell);c.globalCompositeOperation='destination-in';c.drawImage(textures.short02.image,...cell);}c.restore();
 });jersey.dispose();return texture;
}
function drawJerseyPanels(c){
 for(const offset of[0,512]){
  const sideShade=c.createLinearGradient(offset,0,offset+512,0);
  sideShade.addColorStop(0,'rgba(19,8,12,.33)');sideShade.addColorStop(.18,'rgba(19,8,12,.10)');
  sideShade.addColorStop(.5,'rgba(19,8,12,0)');sideShade.addColorStop(.82,'rgba(19,8,12,.10)');
  sideShade.addColorStop(1,'rgba(19,8,12,.33)');
  c.fillStyle=sideShade;c.fillRect(offset,0,512,1024);
  const center=offset+256,neckDepth=offset===0?165:114;
  c.beginPath();c.moveTo(center-64,86);
  c.bezierCurveTo(center-55,neckDepth-11,center-26,neckDepth,center,neckDepth);
  c.bezierCurveTo(center+26,neckDepth,center+55,neckDepth-11,center+64,86);
  c.strokeStyle='rgba(25,13,18,.52)';c.lineWidth=24;c.stroke();
  c.strokeStyle='rgba(250,241,237,.24)';c.lineWidth=5;c.stroke();
  // Keep the collar seam legible in the close camera, using the kit's own atlas.
  c.strokeStyle='rgba(255,239,232,.32)';c.lineWidth=2;c.setLineDash([3,5]);c.stroke();c.setLineDash([]);
  for(const edge of[offset,offset+478]){
   c.fillStyle='rgba(19,8,12,.24)';c.fillRect(edge,170,34,390);
   c.fillStyle='rgba(255,248,244,.26)';c.fillRect(edge+(edge===offset?24:7),170,4,390);
  }
 }
}
export function drawJersey(d,crest,colors){return canvasTexture(1024,1024,c=>{
 c.fillStyle=colors.shirt;
 c.fillRect(0,0,1024,1024);
 if(d.kit&&!d.keeper&&(d.role==='player'||d.role==='substitute')){
  if(d.kit.pattern==='stripes'){
   c.fillStyle=d.kit.stripe??'#a62848';
   for(let x=0;x<1024;x+=128)c.fillRect(x,0,64,1024);
  }else if(d.kit.pattern==='center'){
   for(const x of [256,768]){
    c.fillStyle=colors.ink;
    c.fillRect(x-67,0,134,1024);
    c.fillStyle=d.kit.stripe;
    c.fillRect(x-58,0,116,1024);
   }
  }
 }
 c.strokeStyle='rgba(20,0,0,.055)';c.lineWidth=2;for(let y=0;y<1024;y+=36){c.beginPath();c.moveTo(0,y);c.lineTo(1024,y);c.stroke();}c.fillStyle='rgba(255,255,255,.03)';for(let y=0;y<1024;y+=5)c.fillRect(0,y,1024,1);
 drawJerseyPanels(c);
 const player=d.player,club=d.team==='official'?'MATCH OFFICIAL':d.club?.english??(d.team==='away'?'BORUSSIA DORTMUND':'FC BAYERN MÜNCHEN');c.fillStyle=colors.ink;c.textAlign='center';c.font='bold 43px Arial';c.fillText(club,768,214,292);
 if(player.number){c.font='bold 475px Arial';c.fillText(String(player.number),768,640,player.number<10?120:190);}else{c.font='bold 96px Arial';c.fillText(player.name,768,510,285);}
 c.font='bold 52px Arial';c.fillText(player.name,768,755,290);if(crest&&d.team!=='official')c.drawImage(crest,327,240,53,102);else if(d.club){c.strokeStyle=colors.ink;c.lineWidth=5;c.strokeRect(327,263,53,67);c.font='bold 21px Arial';c.fillText(d.club.code,353,304,46);}
 if(d.team==='official'){c.fillStyle='#18292d';c.fillRect(192,350,128,24);c.fillRect(315,350,92,9);c.font='bold 30px Arial';c.fillText('REFEREE',256,530);}else if(['doctor','physio'].includes(d.role)){c.font='bold 57px Arial';c.fillText('MEDICAL',256,520);}else{const bayern=d.club?.id==='bayern'||!d.club&&d.team==='home';c.font='bold 100px Arial';c.fillText(bayern?'T':d.club?.code||'DORTMUND',256,535,bayern?75:230);}
 });}
