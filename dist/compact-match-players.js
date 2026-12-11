import {THREE} from './kit.js';
import {matchClubs} from './football-teams.js';
import {kitColors} from './football-appearance.js';

const partsPerPlayer=14;

// The first playable view never depends on an image or a model download.
export function buildCompactMatchPlayers(){
 const material=new THREE.MeshStandardMaterial({roughness:.82});
 const root=new THREE.InstancedMesh(new THREE.SphereGeometry(.5,8,6),material,22*partsPerPlayer);
 root.name='Compact match players';
 root.frustumCulled=false;
 root.visible=false;
 root.count=0;
 root.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 const body=new THREE.Object3D(),part=new THREE.Object3D(),matrix=new THREE.Matrix4(),color=new THREE.Color();
 let count=0,fixture,homeId,awayId;

 function draw(x,y,z,width,height,depth,tint,swing=0){
  part.position.set(x,y,z);
  part.scale.set(width,height,depth);
  part.rotation.x=swing;
  part.updateMatrix();
  root.setMatrixAt(count,matrix.multiplyMatrices(body.matrix,part.matrix));
  root.setColorAt(count++,color.set(tint));
 }

 return{root,update(state,time,firstPerson){
  const home=state.homeFixture?.id,away=state.fixture?.id;
  if(!fixture||homeId!==home||awayId!==away){fixture=matchClubs(home,away);homeId=home;awayId=away;}
  count=0;
  for(const player of state.players){
   if(count>=22*partsPerPlayer||player.dismissed||player.trainingInactive||firstPerson&&player.id===state.controlledId)continue;
   const kit=kitColors({team:player.team,keeper:player.keeper,kit:fixture[player.team]?.kit});
   const skin=[0xc69778,0xac7859,0x7d5039,0x574038][(player.number??player.index??0)%4];
   const speed=Math.hypot(player.vx??0,player.vz??0),effort=Math.min(speed/5,1);
   const stride=effort*Math.sin(time*(8+effort*7)+(player.index??0)*1.7);
   const bob=Math.abs(stride)*.035;
   body.position.set(player.x,bob,player.z);
   body.rotation.y=player.yaw??0;
   body.updateMatrix();
   draw(0,1.26,0,.48,.57,.28,kit.shirt);
   draw(0,.96,0,.37,.26,.25,kit.shorts);
   draw(0,1.65,0,.20,.235,.21,skin);
   draw(0,1.73,-.025,.206,.115,.21,0x312620);
   for(const side of [-1,1]){
    const step=stride*side,leg=side*.105;
    draw(side*.25,1.33,-step*.05,.16,.23,.17,kit.shirt,step*.45);
    draw(side*.285,1.075,-step*.14,.088,.36,.10,skin,step*.65);
    draw(leg,.76,step*.086,.17,.36,.18,kit.shorts,-step*.54);
    draw(leg,.38,step*.23,.118,.50,.14,kit.socks,-step*.55);
    draw(leg,Math.max(.074,step*.076),.066+step*.34,.123,.13,.27,0x242931);
   }
  }
  root.count=count;
  root.visible=count>0;
  root.instanceMatrix.needsUpdate=true;
  if(root.instanceColor)root.instanceColor.needsUpdate=true;
  return count/partsPerPlayer;
 }};
}
