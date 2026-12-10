import {createFootballSimulation} from '../dist/football-simulation.js';
import {safeOnlineInput,packOnlineState,validRoomCode,validRoomClaim,ONLINE_PROTOCOL} from '../dist/online-protocol.js';
import {ONLINE_DELTA_CAPABILITY,ONLINE_FLOW_CAPABILITY,encodeOnlineDelta} from '../dist/online-state-delta.js';
import {safePenaltyAim} from '../dist/football-penalty.js';
import {normalizeRules} from '../dist/football-rules.js';
import {defaultSelection,normalizeSelection,validateSelection} from '../dist/football-squads.js';
import {footballClubs,footballTeam} from '../dist/football-teams.js';
const TEAMS=['home','away'],TTL=30*60*1000,GRACE=60*1000,alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const homeDefault='bayern',awayDefault='dortmund';
const seatFlags=()=>({home:false,away:false});
const DELTA_KEYFRAME_INTERVAL=20;
const SNAPSHOT_WINDOW=10,RECEIPT_HISTORY=32,RECOVERY_INTERVAL=1500,RECEIPTS_PER_SECOND=16;
const urgentEvents=new Set(['pass','through','shot','goal','foul','card','penalty-ready','penalty-start','penalty-result']);
const token=()=>crypto.randomUUID().replace(/-/g,'')+crypto.randomUUID().replace(/-/g,'');
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const error=(message,status=400)=>json({error:message},status);
async function body(request){if(Number(request.headers.get('Content-Length'))>1024)throw Error('请求过大');const text=await request.text();if(text.length>1024)throw Error('请求过大');const value=text?JSON.parse(text):{};if(!value||typeof value!=='object'||Array.isArray(value))throw Error('请求无效');return value;}
function allowed(request){const origin=request.headers.get('Origin');return !origin||origin===new URL(request.url).origin;}
export default {async fetch(request,env){
 if(!allowed(request))return error('请从球场网站进入联机',403);const url=new URL(request.url),path=url.pathname.replace(/^\/api\/online/,'');
 if(path==='/health')return json({ok:true,protocol:ONLINE_PROTOCOL});
 if(path==='/rooms'&&request.method==='POST'){
  let options;try{options=await body(request);}catch{return error('房间设置无效');}
  if(options.protocol!==ONLINE_PROTOCOL)return error('联机版本已更新，请刷新网页后重建房间',426);
  const claim=validRoomClaim(options.claim)?options.claim:null;
  const started=Date.now();
  for(let attempt=0;attempt<3;attempt++){
   const bytes=claim?new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`arena-room:${claim}:${attempt}`))).subarray(0,8):crypto.getRandomValues(new Uint8Array(8));
   const code=Array.from(bytes,v=>alphabet[v%alphabet.length]).join('');
   const stub=env.ROOMS.get(env.ROOMS.idFromName(code),{locationHint:'apac'});
   const result=await stub.fetch(new Request(url.origin+'/create',{method:'POST',body:JSON.stringify({code,claim,opponent:options.opponent,rules:options.rules,selection:options.selection,teamChoice:options.teamChoice===true})}));
   if(result.status===409)continue;
   const headers=new Headers(result.headers);
   headers.append('Server-Timing',`arena_room;dur=${Date.now()-started}`);
   return new Response(result.body,{status:result.status,headers});
  }
  return error('暂时无法创建房间，请重试',503);
 }
 const match=path.match(/^\/rooms\/([^/]+)\/(join|socket)$/);if(!match||!validRoomCode(match[1]))return error('房间码无效或入口不存在',404);
 if(match[2]==='join'&&request.method!=='POST'||match[2]==='socket'&&request.method!=='GET')return error('请求方式无效',405);
 return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(new Request(url.origin+'/'+match[2],request));
}};

export class FootballRoom {
 constructor(ctx){this.ctx=ctx;this.meta=null;this.sim=null;this.sockets=new Map();this.inputs={};this.inputSeq={};this.appliedSeq={};this.lastInput={};this.heartbeats={};this.pauses={home:false,away:false};this.seq=0;this.timer=null;this.timerEpoch=0;this.running=false;this.pendingTick=0;this.tickRecoveries=0;this.lastTick=0;this.lastSave=0;this.lastAction={};this.rates={};this.lastRoom='';this.lastRoster=-1;
  this.snapshotSeats=new Map();
  ctx.blockConcurrencyWhile(async()=>{const stored=await ctx.storage.get(['room','simulation']);this.meta=stored.get('room')||null;const saved=stored.get('simulation');if(this.meta?.protocol===ONLINE_PROTOCOL&&saved){this.sim=this.makeSimulation();this.sim.restore(saved);}for(const ws of ctx.getWebSockets()){const attachment=ws.deserializeAttachment();if(attachment?.team){this.setSocket(attachment.team,ws,attachment.stateDelta===true,attachment.stateFlow===true);this.heartbeats[attachment.team]=Date.now();}}if(this.meta&&this.meta.protocol!==ONLINE_PROTOCOL){await this.end('联机版本已更新，请刷新网页后重建房间');return;}if(this.meta){this.pauses=this.meta.pauses||this.pauses;if(this.refresh())await this.persist();}});
 }
 setSocket(team,ws,stateDelta,stateFlow=false){
  this.sockets.set(team,ws);
  if(!stateDelta){this.snapshotSeats.delete(team);return;}
  this.snapshotSeats.set(team,{stateFlow,base:null,framesSinceKeyframe:0,pending:[],lastProgressAt:Date.now(),lastRecoveryAt:0,receiptWindowAt:0,receiptCount:0});
 }
 fixture(){
  const {teamChoice,clubs,opponent,confirmed}=this.meta;
  return{
   teamChoice:teamChoice===true,
   clubs:teamChoice?clubs:{home:homeDefault,away:opponent},
   homeClub:clubs?.home??homeDefault,
   opponent:teamChoice?(clubs?.away??awayDefault):opponent,
   confirmed:confirmed??seatFlags()
  };
 }
 hasSelectedClubs(){return !this.meta.teamChoice||TEAMS.every(team=>!!this.meta.clubs?.[team]);}
 selectionsLocked(){return this.meta.teamChoice&&TEAMS.every(team=>this.meta.confirmed?.[team]);}
 seatResponse(team){
  const {code,tokens,rules,expiresAt}=this.meta;
  return {code,team,token:tokens[team],rules,expiresAt,...this.fixture()};
 }
 makeSimulation(){
  const {homeClub,opponent}=this.fixture(),{rules,lineups,seed}=this.meta;
  const sim=createFootballSimulation({duration:rules.duration,rules,selections:lineups,seed,homeClub,opponent,difficulty:'regular',humanTeams:TEAMS});
  for(const team of TEAMS){
   const preference=this.meta.preferences?.[team];
   if(preference){sim.setControlMode(preference.controlMode,team);sim.setShotKind(preference.shotKind,team);}
  }
  return sim;
 }
 publicRoom(){return{code:this.meta.code,protocol:ONLINE_PROTOCOL,...this.fixture(),rules:this.meta.rules,lineups:this.meta.lineups,intervalReady:this.meta.intervalReady||{},expiresAt:this.meta.expiresAt,started:!!this.meta.started,ended:!!this.meta.ended,rematch:this.meta.rematch||{},reason:this.meta.reason||'',seats:TEAMS.map(team=>({team,connected:this.sockets.has(team),ready:!!this.meta.ready[team],paused:!!this.pauses[team]}))};}
 send(ws,message){try{ws.send(typeof message==='string'?message:JSON.stringify(message));return true;}catch{return false;}}
 broadcast(force=false,ordinary=false){
  if(!this.meta)return;
  const room=this.publicRoom(),roomText=JSON.stringify(room),changed=force||roomText!==this.lastRoom;
  const live=this.sim?.state,details=force||live?.rosterRevision!==this.lastRoster;
  const now=Date.now(),targets=[];
  for(const [team,ws] of this.sockets){
   const lane=this.snapshotSeats.get(team),base=lane?.base;
   const transition=live&&(!base||Math.round(live.time*1000)/1000<base.time||live.eventCount<base.eventCount||
    live.phase!==base.phase||live.paused!==base.paused||live.competition?.period!==base.competition?.period||
    live.setPiece?.stage!==base.setPiece?.stage||live.competition?.shootout?.stage!==base.competition?.shootout?.stage);
   const urgent=transition||live&&base&&live.events.some(event=>event.id>base.eventCount&&urgentEvents.has(event.type));
   const saturated=lane?.stateFlow&&lane.pending.length>=SNAPSHOT_WINDOW;
   const recovery=saturated&&now-Math.max(lane.lastProgressAt,lane.lastRecoveryAt)>=RECOVERY_INTERVAL;
   if(ordinary&&live&&saturated&&!changed&&!details&&!urgent&&!recovery)continue;
   const keyframe=!!(lane&&live&&(details||transition||recovery||lane.framesSinceKeyframe>=DELTA_KEYFRAME_INTERVAL-1));
   targets.push({ws,lane,keyframe,recovery});
  }
  if(!targets.length)return;
  const detailed=details||targets.some(target=>target.keyframe);
  const state=live?{...packOnlineState(live,++this.seq,this.appliedSeq,detailed),
   serverClock:{lagMs:Math.round(this.pendingTick*1000),recoveries:this.tickRecoveries}}:null;
  this.lastRoom=roomText;this.lastRoster=live?.rosterRevision??-1;
  const packet={type:'state',...(changed?{room}:{})};
  let regularState=state;
  if(state&&detailed&&!details){
   const {teamSheets,discipline,...withoutDetails}=state;
   regularState=withoutDetails;
  }
  let fullMessage,detailMessage,regularBase,detailBase;
  const encodedByBase=new Map();
  for(const {ws,lane,keyframe,recovery} of targets){
   let message;
   if(keyframe)message=detailMessage??=JSON.stringify({...packet,state});
   else{
    fullMessage??=JSON.stringify({...packet,state:regularState});
    message=fullMessage;
    if(lane?.base&&regularState){
     if(!encodedByBase.has(lane.base)){
      const delta=encodeOnlineDelta(lane.base,regularState),encoded=delta&&JSON.stringify({...packet,delta});
      encodedByBase.set(lane.base,encoded&&encoded.length<fullMessage.length?encoded:fullMessage);
     }
     message=encodedByBase.get(lane.base);
    }
   }
   if(!this.send(ws,message)||!lane)continue;
   // Retain exactly what this seat can decode. Mutable simulation fields are
   // detached once per payload shape and shared by seats on that baseline.
   if(!state){lane.base=null;lane.pending.length=0;lane.framesSinceKeyframe=0;continue;}
   lane.base=keyframe?(detailBase??=structuredClone(state)):(regularBase??=structuredClone(regularState));
   lane.framesSinceKeyframe=keyframe?0:lane.framesSinceKeyframe+1;
   if(lane.stateFlow){
    lane.pending.push(state.seq);
    if(lane.pending.length>RECEIPT_HISTORY)lane.pending.shift();
    if(recovery)lane.lastRecoveryAt=now;
   }
  }
 }
 receiveSnapshotReceipt(team,seq,now){
  const lane=this.snapshotSeats.get(team);
  if(!lane?.stateFlow||!Number.isSafeInteger(seq))return;
  if(now-lane.receiptWindowAt>=1000){lane.receiptWindowAt=now;lane.receiptCount=0;}
  if(++lane.receiptCount>RECEIPTS_PER_SECOND)return;
  const index=lane.pending.indexOf(seq);
  if(index<0)return;
  lane.pending.splice(0,index+1);
  lane.lastProgressAt=this.heartbeats[team]=now;
 }
 async persist(){if(!this.meta)return;this.meta.pauses=this.pauses;await this.ctx.storage.put({room:this.meta,...(this.sim?{simulation:this.sim.checkpoint()}:{})});}
 async fetch(request){
  const path=new URL(request.url).pathname,now=Date.now();
  if(path==='/create'){
   let b;try{b=await body(request);}catch{return error('房间设置无效');}
   if(this.meta){
    if(!b.claim||b.claim!==this.meta.hostClaim)return error('房间已存在',409);
    if(this.meta.ended||this.meta.expiresAt<=Date.now())return error('房间已结束，请重新创建',410);
    return json(this.seatResponse('home'));
   }
   const teamChoice=b.teamChoice===true,opponent=teamChoice?awayDefault:footballTeam(b.opponent).id;
   const lineups=teamChoice?{home:null,away:null}:{home:normalizeSelection(b.selection,'home',opponent),away:defaultSelection('away',opponent)};
   this.meta={code:b.code,hostClaim:b.claim,opponent,protocol:ONLINE_PROTOCOL,rules:normalizeRules(b.rules),lineups,intervalReady:{},seed:crypto.getRandomValues(new Uint32Array(1))[0],tokens:{home:token(),away:null},ready:seatFlags(),expiresAt:now+TTL,started:false,ended:false,disconnectAt:null,
    ...(teamChoice&&{teamChoice,clubs:{home:null,away:null},confirmed:seatFlags()})};
   const savedAt=Date.now();
   try{await Promise.all([this.persist(),this.ctx.storage.setAlarm(this.meta.expiresAt)]);}
   catch(error){this.meta=null;throw error;}
   const created=json(this.seatResponse('home'),201);
   created.headers.set('Server-Timing',`arena_store;dur=${Date.now()-savedAt}`);
   return created;
  }
  if(!this.meta||this.meta.expiresAt<=now||this.meta.ended)return error('房间已结束或过期，请重新创建',410);
  if(path==='/join'){
   let b;try{b=await body(request);}catch{return error('加入请求无效');}
   if(b.protocol!==ONLINE_PROTOCOL)return error('联机版本已更新，请刷新网页',426);
   const team=TEAMS.find(t=>b.token&&this.meta.tokens[t]===b.token);
   if(team)return json(this.seatResponse(team));
   const claim=validRoomClaim(b.claim)?b.claim:null;
   if(this.meta.tokens.away){
    if(claim&&claim===this.meta.awayClaim)return json(this.seatResponse('away'));
    return error('房间已有两位玩家，请核对房间码',409);
   }
   this.meta.tokens.away=token();
   this.meta.awayClaim=claim;
   await this.persist();
   return json(this.seatResponse('away'));
  }
  if(path!=='/socket'||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return error('需要实时连接',426);
  const protocols=(request.headers.get('Sec-WebSocket-Protocol')||'').split(',').map(v=>v.trim()),credential=protocols.find(p=>p.startsWith('seat.'))?.slice(5),team=TEAMS.find(t=>credential&&this.meta.tokens[t]===credential);if(!team||!protocols.includes('arena-v2'))return error('房间身份已失效，请重新加入',403);
  const pair=new WebSocketPair(),client=pair[0],server=pair[1],previous=this.sockets.get(team),stateDelta=protocols.includes(ONLINE_DELTA_CAPABILITY),stateFlow=stateDelta&&protocols.includes(ONLINE_FLOW_CAPABILITY);this.ctx.acceptWebSocket(server,[team]);server.serializeAttachment({team,stateDelta,stateFlow});this.setSocket(team,server,stateDelta,stateFlow);if(!protocols.includes('ready-v1'))this.meta.ready[team]=false;this.heartbeats[team]=now;this.inputs[team]=safeOnlineInput();this.inputSeq[team]=this.appliedSeq[team]=0;this.lastInput[team]=now;if(previous){try{previous.close(4001,'此席位已在另一个页面连接');}catch{}}
  this.send(server,{type:'welcome',team,protocol:ONLINE_PROTOCOL,room:this.publicRoom(),...(stateFlow&&{stateFlow})});if(this.refresh())await this.persist();this.broadcast(true);return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':'arena-v2'}});
 }
 async webSocketMessage(ws,message){
  const team=ws.deserializeAttachment()?.team;if(!team||this.sockets.get(team)!==ws)return;if(typeof message!=='string'||message.length>1536){ws.close(1009,'消息过大');return;}let packet;try{packet=JSON.parse(message);}catch{return;}if(!packet||typeof packet!=='object'||Array.isArray(packet))return;const now=Date.now();
  if(packet.type==='snapshot-receipt'){this.receiveSnapshotReceipt(team,packet.seq,now);return;}
  const rate=this.rates[team];if(!rate||now-rate.at>1000)this.rates[team]={at:now,n:1};else if(++rate.n>90){ws.close(1008,'发送过于频繁，请重新加入');return;}this.heartbeats[team]=now;
  if(packet.type==='ping'){
   if(this.refresh()){await this.persist();this.broadcast(true);}
   this.send(ws,{type:'pong',at:packet.at});return;
  }
  if(packet.type==='input'){
   if(packet.seq!==undefined){if(!Number.isSafeInteger(packet.seq)||packet.seq<=0||packet.seq<=(this.inputSeq[team]||0))return;this.inputSeq[team]=packet.seq;}
   if(this.running){this.inputs[team]=safeOnlineInput(packet);this.lastInput[team]=now;}
   return;
  }
  const reply=result=>this.send(ws,{type:'result',id:packet.id,...result});
  if(packet.type==='club'){
   if(!this.meta.teamChoice||this.meta.started||this.selectionsLocked()){
    reply({ok:false,error:'本房间当前不能更改球队'});return;
   }
   const club=packet.club;
   if(!footballClubs.some(candidate=>candidate.id===club)){reply({ok:false,error:'请选择有效的球队'});return;}
   if(club===this.meta.clubs[team]){reply({ok:true});return;}
   this.meta.clubs[team]=club;
   const {homeClub,opponent}=this.fixture();
   this.meta.lineups[team]=defaultSelection(team,opponent,homeClub);
   this.meta.ready=seatFlags();
   // Both seats confirm the actual matchup. Changing either club makes those confirmations stale.
   this.meta.confirmed=seatFlags();
   await this.persist();this.broadcast(true);reply({ok:true});return;
  }
  if(packet.type==='confirm'){
   if(this.selectionsLocked()&&packet.confirmed===true){reply({ok:true});return;}
   if(!this.meta.teamChoice||this.meta.started||this.selectionsLocked()){
    reply({ok:false,error:'双方已确认，当前不能更改'});return;
   }
   if(packet.confirmed===true){
    if(!this.hasSelectedClubs()){reply({ok:false,error:'请等双方选好球队'});return;}
    if(TEAMS.some(side=>packet.clubs?.[side]!==this.meta.clubs[side])){
     reply({ok:false,error:'对阵已更新，请重新确认'});return;
    }
   }
   this.meta.confirmed[team]=packet.confirmed===true;
   await this.persist();this.broadcast(true);reply({ok:true});return;
  }
  if(packet.type==='lineup'){
   if(this.meta.started){reply({ok:false,error:'比赛已开始，请使用战术与替补'});return;}
   if(this.selectionsLocked()){reply({ok:false,error:'双方已确认，请进入比赛后调整阵容'});return;}
   if(this.meta.teamChoice&&!this.meta.clubs[team]){reply({ok:false,error:'请先选择球队'});return;}
   const {homeClub,opponent}=this.fixture();
   const checked=validateSelection(packet.selection,team,opponent,homeClub);
   if(!checked.ok){reply(checked);return;}
   this.meta.lineups[team]=checked.selection;this.meta.ready[team]=false;
   if(this.meta.teamChoice)this.meta.confirmed[team]=false;
   await this.persist();this.broadcast(true);reply({ok:true});return;
  }
  if(packet.type==='rules'){
   if(team!=='home'||this.meta.started){reply({ok:false,error:'只有房主能在开球前调整赛制'});return;}
   if(this.selectionsLocked()){reply({ok:false,error:'双方已确认，当前不能调整赛制'});return;}
   this.meta.rules=normalizeRules(packet.rules);this.meta.ready=seatFlags();
   if(this.meta.teamChoice)this.meta.confirmed=seatFlags();
   await this.persist();this.broadcast(true);reply({ok:true});return;
  }
  if(packet.type==='continue'){
   if(this.sim?.state.phase!=='interval'){reply({ok:false,error:'当前不在中场休息'});return;}
   (this.meta.intervalReady??={})[team]=true;
   this.refresh();await this.persist();this.broadcast(true);reply({ok:true});return;
  }
  if(packet.type==='formation'||packet.type==='substitute'){if(!this.sim||this.sim.state.phase==='fulltime'){reply({ok:false,error:'当前不能调整比赛阵容'});return;}const result=packet.type==='formation'?this.sim.setFormation(team,packet.formation):this.sim.substitute(team,packet.outId,packet.inNumber);if(result.ok){if(this.sim.state.phase==='interval')this.meta.intervalReady[team]=false;if(packet.type==='formation')this.meta.lineups[team].formation=packet.formation;await this.persist();this.broadcast(true);}reply(result);return;}
  if(packet.type==='ready'){
   if(packet.ready===true&&this.meta.teamChoice&&(!this.hasSelectedClubs()||!this.selectionsLocked())){
    if(packet.id!==undefined)reply({ok:false,error:'双方确认阵容后才能开球'});
    return;
   }
   const ready=packet.ready===true,changed=this.meta.ready[team]!==ready,started=this.meta.started;
   this.meta.ready[team]=ready;
   const resumed=this.refresh();
   if(changed||resumed||started!==this.meta.started){await this.persist();this.broadcast();}
   if(packet.id!==undefined)reply({ok:true});
   return;
  }
  if(packet.type==='pause'){this.pauses[team]=packet.paused===true;if(packet.paused===true&&this.sim?.state.phase==='interval')this.meta.intervalReady[team]=false;this.refresh();await this.persist();this.broadcast();return;}
  if(packet.type==='leave'){await this.end('朋友已离开房间');return;}
  if(packet.type==='rematch'&&this.sim?.state.phase==='fulltime'){this.meta.ready[team]=true;if(this.meta.rematch?.[team])return;this.meta.rematch={...this.meta.rematch,[team]:true};if(TEAMS.every(t=>this.meta.rematch[t])){this.meta.rematch={};this.meta.intervalReady={};this.lastRoster=-1;this.sim=this.makeSimulation();this.pauses={home:false,away:false};this.meta.started=true;this.refresh();}await this.persist();this.broadcast();return;}
  if(packet.type==='mode'||packet.type==='shot-kind'){
   const preference=this.meta.preferences??={};preference[team]??={controlMode:'semi',shotKind:'drive'};
   if(packet.type==='mode'){preference[team].controlMode=['manual','semi','assisted'].includes(packet.mode)?packet.mode:'semi';this.sim?.setControlMode(preference[team].controlMode,team);}
   else{preference[team].shotKind=['drive','finesse','lob'].includes(packet.kind)?packet.kind:'drive';this.sim?.setShotKind(preference[team].shotKind,team);}
   await this.persist();this.broadcast();return;
  }
  if(!this.sim||this.sim.state.paused||!this.meta.started)return;
  if(packet.type==='action'&&['pass','through','shoot','switch','tackle','penalty-ready'].includes(packet.action)){
   if(now-(this.lastAction[team]||0)<70)return;this.lastAction[team]=now;const direction=safeOnlineInput(packet.direction),penaltyAim=packet.penaltyAim&&safePenaltyAim(packet.penaltyAim),eventCount=this.sim.state.eventCount;
   const state=this.sim.state;
   let targetId;
   if(packet.action==='through'&&state.phase==='playing'&&!state.setPiece&&Math.hypot(direction.x,direction.z)>.18&&
      typeof packet.fromId==='string'&&packet.fromId===state.controlledIds[team]&&packet.fromId===state.ball.ownerId&&
      typeof packet.targetId==='string'&&packet.targetId!==packet.fromId){
    const target=state.players.find(player=>player.id===packet.targetId&&player.team===team&&!player.dismissed&&!player.keeper&&!player.trainingInactive);
    targetId=target?.id;
   }
   const accepted=this.sim.action(packet.action,{direction,penaltyAim,targetId,power:Number.isFinite(packet.power)?Math.max(.15,Math.min(1,packet.power)):.5,kind:state.shotKinds[team]},team);
   this.broadcast(false,!accepted&&this.sim.state.eventCount===eventCount);
  }
 }
 stopTimer(){if(this.timer!==null)clearInterval(this.timer);this.timer=null;this.timerEpoch++;}
 refresh(){if(!this.meta||this.meta.ended)return;const now=Date.now(),connected=TEAMS.every(t=>this.sockets.has(t)),ready=TEAMS.every(t=>this.meta.ready[t]);if(connected)this.meta.disconnectAt=null;else if(this.meta.started&&!this.meta.disconnectAt){this.meta.disconnectAt=now+GRACE;this.ctx.storage.setAlarm(Math.min(this.meta.expiresAt,this.meta.disconnectAt));}
  if(connected&&ready&&!this.meta.started&&this.hasSelectedClubs()&&(!this.meta.teamChoice||this.selectionsLocked())){
   this.sim=this.makeSimulation();this.meta.started=true;
  }
  // A confirmation can arrive while the other seat is disconnected. The
  // replacement socket can finish the handshake without another button tap.
  const resumedInterval=connected&&ready&&this.sim?.state.phase==='interval'&&
   TEAMS.every(t=>this.meta.intervalReady?.[t])&&this.sim.continuePeriod();
  if(resumedInterval){this.meta.intervalReady={};this.pauses=seatFlags();}
  const run=connected&&ready&&this.meta.started&&!TEAMS.some(t=>this.pauses[t])&&!['fulltime','interval'].includes(this.sim?.state.phase),wasRunning=this.running;this.running=!!run;if(this.sim)this.sim.setPaused(!run);
  if(!run){
   if(wasRunning)for(const team of TEAMS){
    this.inputs[team]=safeOnlineInput();
    this.sim.state.chargePowers[team]=0;
   }
   this.stopTimer();this.pendingTick=0;this.lastTick=now;return false;
  }
  // An OPEN socket can outlive a lost/stalled callback. Heartbeats and room
  // commands repair its timer; a generation guard rejects any old queued tick.
  if(wasRunning&&(this.timer===null||now-this.lastTick>1000)){this.pendingTick+=Math.max(0,(now-this.lastTick)/1000);this.tickRecoveries++;this.stopTimer();}
  if(this.timer===null){this.lastTick=now;this.lastSave=now;const epoch=++this.timerEpoch;this.timer=setInterval(()=>{if(epoch===this.timerEpoch)this.tick();},50);}
  return resumedInterval;
 }
 tick(){const now=Date.now();if(now>=this.meta.expiresAt){this.end('房间已到期');return;}for(const team of TEAMS){if(now-(this.heartbeats[team]||0)>20000){const ws=this.sockets.get(team);if(ws){try{ws.close(4000,'连接超时');}catch{}this.disconnected(ws);}}if(now-(this.lastInput[team]||0)>500)this.inputs[team]=safeOnlineInput();}if(this.timer===null)return;
  this.pendingTick+=Math.max(0,(now-this.lastTick)/1000);this.lastTick=now;for(const team of TEAMS){this.sim.state.chargePowers[team]=this.inputs[team]?.power||0;this.appliedSeq[team]=this.inputSeq[team]||0;}
  // The simulation clamps an individual update to .25s. Keep delayed active
  // time instead of permanently throwing away every interval above .15s, but
  // bound a callback to two updates so recovery cannot monopolise the room.
  let budget=Math.min(.5,this.pendingTick);while(budget>1e-8&&!this.sim.state.paused&&!['fulltime','interval'].includes(this.sim.state.phase)){const dt=Math.min(.25,budget);this.sim.update(dt,this.inputs);this.pendingTick=Math.max(0,this.pendingTick-dt);budget-=dt;}
  if(['fulltime','interval'].includes(this.sim.state.phase)){this.refresh();this.persist();}else if(now-this.lastSave>30000){this.lastSave=now;this.persist();}this.broadcast(false,true);
 }
 async disconnected(ws){const team=ws.deserializeAttachment()?.team;if(this.sockets.get(team)!==ws)return;this.sockets.delete(team);this.snapshotSeats.delete(team);this.inputs[team]=safeOnlineInput();this.refresh();await this.persist();this.broadcast();}
 webSocketClose(ws){return this.disconnected(ws);}
 webSocketError(ws){try{ws.close(1011,'连接中断');}catch{}return this.disconnected(ws);}
 async end(reason){if(!this.meta)return;this.meta.ended=true;this.meta.reason=reason;this.running=false;this.pendingTick=0;this.stopTimer();if(this.sim)this.sim.setPaused(true);this.broadcast(true);for(const ws of this.sockets.values()){try{ws.close(4004,reason);}catch{}}this.sockets.clear();this.snapshotSeats.clear();await this.ctx.storage.deleteAll();}
 async alarm(){if(!this.meta)return;const now=Date.now();if(now>=this.meta.expiresAt||this.meta.disconnectAt&&now>=this.meta.disconnectAt){await this.end(this.meta.disconnectAt?'朋友未能重连，房间已结束':'房间已到期');return;}await this.ctx.storage.setAlarm(Math.min(this.meta.expiresAt,this.meta.disconnectAt||Infinity));}
}
