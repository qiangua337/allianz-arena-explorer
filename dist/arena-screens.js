import {THREE,mesh,box,canvasTexture,getCrestImage} from './kit.js';
import {defaultHomeClub,footballTeam} from './football-teams.js';
import {matchTime} from './football-controls.js';
import {periodLabel,intervalLabel} from './football-rules.js';
const screenWidth=1536,screenHeight=864,screenBackground='#101b25';
const clockPanel={x:512,y:68,width:512,height:64,baseline:110};
const scorePanel={x:432,y:246,width:672,height:192,baseline:405};

function paintPanel(texture,panel,text,font,fill){
 const {x,y,width,height,baseline}=panel,c=texture.image.getContext('2d');
 c.fillStyle=screenBackground;c.fillRect(0,0,width,height);c.textAlign='center';
 c.font=font;c.fillStyle=fill;
 c.fillText(text,screenWidth/2-x,baseline-y,width);
 texture.needsUpdate=true;
}

function mountPanel(face,panel,material,name){
 const {width,height}=face.geometry.parameters;
 const w=panel.width/screenWidth,h=panel.height/screenHeight;
 const x=(panel.x/screenWidth+w/2-.5)*width,y=(.5-panel.y/screenHeight-h/2)*height;
 const overlay=mesh(new THREE.PlaneGeometry(width*w,height*h),material,face,x,y,.003);
 overlay.name=name;
 overlay.visible=false;
 return overlay;
}

export function buildArenaScreens(bowl,batch,{dark,steel}){
 function displayArtwork(match){
  return canvasTexture(screenWidth,screenHeight,c=>{
   const gradient=c.createLinearGradient(0,0,screenWidth,screenHeight);
   gradient.addColorStop(0,match?'#1c2831':'#78162e');
   gradient.addColorStop(1,'#0d171e');
   c.fillStyle=gradient;c.fillRect(0,0,screenWidth,screenHeight);
   c.fillStyle='#b01d35';c.fillRect(0,0,screenWidth,16);
   c.textAlign='center';c.fillStyle='#eaeef2';c.font='600 38px Arial';
   c.fillText(match?'PRE-MATCH · EXHIBITION':'FC BAYERN MÜNCHEN',768,96);
   if(match){
    c.drawImage(getCrestImage('home'),190,200,205,205);
    c.drawImage(getCrestImage('away'),1140,200,205,205);
    c.fillStyle='#f3f1e9';c.font='600 62px Arial';
    c.fillText('FC BAYERN',292,503);c.fillText('DORTMUND',1244,503);
    c.font='600 190px Arial';c.fillText('0 : 0',768,403);
    c.fillStyle='#b01d35';c.fillRect(190,591,205,7);
    c.fillStyle='#ddc132';c.fillRect(1140,591,205,7);
   }else{
    c.drawImage(getCrestImage('home'),578,147,380,380);
    c.fillStyle='#f8f7ed';c.font='700 119px Arial';c.fillText('ALLIANZ ARENA',768,667);
   }
   c.fillStyle='#e7e3de';c.font='500 46px Arial';
   c.fillText(match?'FC BAYERN MÜNCHEN × BORUSSIA DORTMUND':'WILLKOMMEN · MIA SAN MIA',768,778);
  });
 }
 const welcome=displayArtwork(false);
 const material=new THREE.MeshBasicMaterial({map:welcome,toneMapped:false});
 let live,preMatch;
 const clockTexture=canvasTexture(clockPanel.width,clockPanel.height,()=>{});
 const scoreTexture=canvasTexture(scorePanel.width,scorePanel.height,()=>{});
 // An opaque inset uses the existing basic shader and depth test. The small
 // depth bias keeps it on the LED surface even at the opposite goal.
 const makePanelMaterial=map=>new THREE.MeshBasicMaterial({map,toneMapped:false,polygonOffset:true,polygonOffsetUnits:-2});
 const clockMaterial=makePanelMaterial(clockTexture),scoreMaterial=makePanelMaterial(scoreTexture),overlays=[];
 for(const z of[-78,78]){
  const group=new THREE.Group();group.name='Arena LED scoreboard';group.position.set(0,42.5,z);if(z>0)group.rotation.y=Math.PI;
  bowl.add(group);box(group,19.4,11.3,.55,0,0,0,dark);
  const front=mesh(new THREE.PlaneGeometry(18.8,10.6),material,group,0,0,.3);
  const rear=mesh(new THREE.PlaneGeometry(8.1,4.55),material,group,0,0,-.3);rear.rotation.y=Math.PI;
  for(const face of[front,rear])overlays.push(mountPanel(face,clockPanel,clockMaterial,'Live LED clock'),mountPanel(face,scorePanel,scoreMaterial,'Live LED score'));
  for(const x of[-7,7])batch.add(.16,6,.16,x,46,z,steel);
 }
 let clubPair,lastClock,lastScore;
 function paintClubs(home,away){
  live??=canvasTexture(screenWidth,screenHeight,()=>{});
  const c=live.image.getContext('2d');
  c.fillStyle=screenBackground;c.fillRect(0,0,screenWidth,screenHeight);
  c.fillStyle='#b01d35';c.fillRect(0,0,screenWidth,18);c.textAlign='center';
  const clubLabel=club=>club.id===defaultHomeClub?'FC BAYERN':club.english;
  for(const [club,x] of [[home,292],[away,1240]]){
   const crest=club.id===defaultHomeClub?'home':club.id==='dortmund'?'away':null;
   if(crest)c.drawImage(getCrestImage(crest),x-102.5,205,205,205);
   else{
    c.fillStyle=club.kit.shirt;c.beginPath();c.arc(x,307,105,0,Math.PI*2);c.fill();
    c.fillStyle=club.kit.ink;c.font='bold 75px Arial';c.fillText(club.code,x,335);
   }
   c.fillStyle='#f3f1e9';c.font='600 60px Arial';c.fillText(club.id===defaultHomeClub?'FC BAYERN':club.code,x,510);
   c.fillStyle=club.kit.shirt;c.fillRect(x-102.5,587,205,7);
  }
  c.font='600 39px Arial';c.fillStyle='#dde6ec';c.fillText(clubLabel(home)+' × '+clubLabel(away),768,740,1430);
  live.needsUpdate=true;
 }
 return{
  setMatchday(on){
   if(on)preMatch??=displayArtwork(true);
   material.map=on?preMatch:welcome;
   for(const overlay of overlays)overlay.visible=false;
  },
  setMatchScore(state){
   const away=state.fixture;if(!away)return;
   const home=state.homeFixture??footballTeam(defaultHomeClub),pair=home.id+':'+away.id;
   const shootout=state.competition?.shootout;
   const penalties=shootout&&state.competition.stage==='shootout';
   const phase=state.phase==='fulltime'?'全场结束':state.phase==='interval'?intervalLabel(state.competition):periodLabel(state);
   const clock=penalties?'点球大战 · '+shootout.home.filter(Boolean).length+' – '+shootout.away.filter(Boolean).length:phase+' · '+matchTime(state);
   const score=state.score.home+' : '+state.score.away;
   if(pair!==clubPair){clubPair=pair;paintClubs(home,away);}
   if(clock!==lastClock){
    lastClock=clock;
    paintPanel(clockTexture,clockPanel,clock,'600 40px Arial, sans-serif','#dbe7ed');
   }
   if(score!==lastScore){lastScore=score;paintPanel(scoreTexture,scorePanel,score,'600 180px Arial','#f3f1e9');}
   if(material.map!==live){material.map=live;for(const overlay of overlays)overlay.visible=true;}
  }
 };
}
