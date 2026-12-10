import {safeOnlineInput,applyOnlineState} from './online-protocol.js';
import {safePenaltyAim} from './football-penalty.js';
import {createFootballSimulation} from './football-simulation.js';
import {createOnlinePrediction,createOnlineInterpolation} from './online-prediction.js';
import {createOnlineKickPresentation} from './online-kick-presentation.js';
export {requestOnlineSeat,createOnlineSession} from './online-session.js';

export function createOnlineSimulation(session,settings={}, {now=()=>performance.now(),onInputInterrupted}={}){
 const room=session.room,roomRules=room?.rules||session.rules||settings.rules;
 const simulation=createFootballSimulation({...settings,homeClub:room?.homeClub??session.homeClub,opponent:room?.opponent??session.opponent,rules:roomRules,duration:roomRules?.duration||180,selections:room?.lineups||settings.selections,humanTeams:['home','away']});
 const state=simulation.state,team=session.team,prediction=createOnlinePrediction(team),interpolation=createOnlineInterpolation(),kick=createOnlineKickPresentation(team);state.controlledId=state.controlledIds[team];state.localTeam=team;state.paused=true;state.online=true;state.kickPresentation=null;state.kickAudioEventIds=[];
 const idleInput=safeOnlineInput();
 let frameClock=now(),lastInputAt=-Infinity,lastInput=null,closed=false,lastPacket=null,lastSequence=0,rawInput=null,normalizedInput=null;
 let predictionClock=frameClock,localInput=idleInput,hasInputBoundary=false;
 let pendingInput=null,inputTimer=null,lastUrgentStopAt=-Infinity,hadLiveInput=false;
 const changedInputInterval=1000/60;
 function canSendIntent(){return !closed&&!state.paused&&session.connection==='connected'&&session.room?.started&&!session.room.ended&&['playing','penalties'].includes(state.phase);}
 function discardPendingInput(){clearTimeout(inputTimer);inputTimer=null;pendingInput=null;}
 function receive(){
  const packet=session.packet;
  if(packet&&packet!==lastPacket){
   lastPacket=packet;
   const prior=packet.controlledIds?.[team]!==state.controlledId&&state.players.find(p=>p.id===state.controlledId);
   const former=prior?{id:prior.id,x:prior.x,z:prior.z,yaw:prior.yaw,vx:prior.vx,vz:prior.vz}:null;
   if(applyOnlineState(state,packet,team)){
    kick.receive(state,packet,Math.max(frameClock,now()));
    prediction.receive(state,packet.ack?.[team]||0);
    interpolation.receive(state,former);
   }
  }
  if(session.connection!=='connected'||!session.room?.started||session.room?.ended){
   state.paused=true;prediction.clear();interpolation.clear();kick.clear(state);state.predictionSeconds=0;
  }
  const liveInput=canSendIntent();
  if(!liveInput){
   discardPendingInput();resetLocalInput();
   if(hadLiveInput)onInputInterrupted?.();
  }
  hadLiveInput=liveInput;
  state.onlineStatus=session.connection;
 }
 const unsubscribe=session.subscribe(receive);receive();
 function sameMovement(a,b){return a===b||!!a&&!!b&&a.x===b.x&&a.z===b.z&&a.sprint===b.sprint&&a.defend===b.defend&&a.charging===b.charging;}
 function sameInput(a,b){return sameMovement(a,b)&&a?.power===b?.power;}
 function resetLocalInput(){
  predictionClock=Math.max(frameClock,now());
  localInput=idleInput;
  hasInputBoundary=false;
 }
 function advanceLocal(at,input){
  const elapsed=Math.max(0,(at-predictionClock)/1000);
  predictionClock=Math.max(predictionClock,at);
  const sequence=lastSequence>0&&!sameMovement(input,lastInput)?Infinity:lastSequence;
  prediction.update(state,elapsed,input,sequence);
 }
 function normalize(input){
  if(state.paused)return idleInput;
  const {x,z,sprint,defend,charging}=input??idleInput;
  // Only the remote charging preview needs steps. The released kick carries exact power.
  const power=charging?Math.round((state.chargePower||0)*20)/20:0;
  // Prediction retains prior input objects, so only replace a snapshot on change.
  if(!rawInput||x!==rawInput.x||z!==rawInput.z||sprint!==rawInput.sprint||defend!==rawInput.defend||charging!==rawInput.charging||power!==rawInput.power){
   rawInput={x,z,sprint,defend,charging,power};
   normalizedInput=safeOnlineInput(rawInput);
  }
  return normalizedInput;
 }
 function sendControl(safe,at){
  discardPendingInput();
  lastSequence=session.sendInput(safe)||0;
  if(lastSequence>0)prediction.sequencePending(lastSequence);
  lastInputAt=at;
  lastInput=safe;
 }
 function submitPendingInput(){
  inputTimer=null;
  if(!pendingInput||!canSendIntent()||sameInput(pendingInput,lastInput)){discardPendingInput();return;}
  const at=Math.max(frameClock,now()),remaining=changedInputInterval-(at-lastInputAt);
  if(remaining<=.001)sendControl(pendingInput,at);
  else inputTimer=setTimeout(submitPendingInput,Math.ceil(remaining));
 }
 function flushInput(input){
  if(!canSendIntent())return;
  pendingInput=normalize(input);
  const at=Math.max(frameClock,now());
  if(!sameMovement(pendingInput,localInput)){
   // Integrate the previous direction until the event. A press and release
   // between frames still produces a small movement on the next paint.
   advanceLocal(at,localInput);
   localInput=pendingInput;
   hasInputBoundary=true;
  }
  if(sameInput(pendingInput,lastInput)){discardPendingInput();return;}
  // Releasing the stick must stop held direction even during a slow draw.
  // Bound bypasses to ten per second in addition to the normal 60 Hz cap.
  if((lastInput?.x||lastInput?.z)&&!pendingInput.x&&!pendingInput.z&&
     at-lastInputAt<changedInputInterval&&at-lastUrgentStopAt>=100){
   lastUrgentStopAt=at;
   sendControl(pendingInput,at);
   return;
  }
  // Coalesce touch events when the render loop or another input has just sent.
  if(inputTimer===null)submitPendingInput();
 }
 function clearInput(){
  discardPendingInput();
  resetLocalInput();
  kick.clear(state);
  if(!closed&&session.connection==='connected'&&!sameInput(lastInput,idleInput))sendControl(idleInput,Math.max(frameClock,now()));
 }
 function update(dt,input={}){
  if(closed)return state;
  frameClock=Math.max(frameClock+Math.min(dt,.1)*1000,now());
  const safe=normalize(input),sinceSent=frameClock-lastInputAt,interval=state.paused?200:50;
  interpolation.update(state,dt,session.jitter||0);
  if(hasInputBoundary)advanceLocal(frameClock,localInput);
  const changed=!sameInput(safe,lastInput);
  if(session.connection==='connected'&&(sinceSent>=interval-.001||changed&&sinceSent>=changedInputInterval-.001))sendControl(safe,frameClock);
  else if(pendingInput){
   if(!changed)discardPendingInput();
   else pendingInput=safe;
  }
  if(!hasInputBoundary)advanceLocal(frameClock,safe);
  localInput=safe;
  hasInputBoundary=false;
  state.predictionSeconds=prediction.pendingSeconds;
  kick.update(state,frameClock);
  return state;
 }
 function action(type,options={}){
  if(!canSendIntent())return false;
  const direction=safeOnlineInput(options.direction),penaltyAim=options.penaltyAim&&safePenaltyAim(options.penaltyAim);
  const power=Number.isFinite(options.power)?Math.max(.15,Math.min(1,options.power)):.5;
  const at=Math.max(frameClock,now()),plan=kick.prepare(state,type,direction,power,at);
  const targetId=plan?.flight.directed?plan.flight.targetId:null;
  const sent=session.send({type:'action',action:type,direction,power:options.power,...(penaltyAim?{penaltyAim}:{}),
   ...(targetId?{fromId:plan.player.id,targetId}:{})});
  if(sent&&!kick.begin(state,type,power,at,session.latency,plan)){
   prediction.animate(type,session.latency,{...options,direction,penaltyAim},state.shotKind);
  }
  return sent;
 }
 return{state,network:session,continuePeriod(){return session.request({type:'continue'});},setFormation(team,formation){return session.request({type:'formation',formation});},substitute(team,outId,inNumber){return session.request({type:'substitute',outId,inNumber});},ready(){session.send({type:'mode',mode:settings.controlMode||'semi'});session.send({type:'shot-kind',kind:settings.shotKind||'drive'});session.setReady(true);},dispose({keepSession=false}={}){if(closed)return;closed=true;discardPendingInput();unsubscribe();prediction.clear();interpolation.clear();kick.clear(state);if(!keepSession)session.leave();},update,flushInput,clearInput,action,setPaused(value){discardPendingInput();resetLocalInput();sendControl(idleInput,Math.max(frameClock,now()));session.send({type:'pause',paused:!!value});if(value){state.paused=true;prediction.clear();interpolation.clear();kick.clear(state);}},setControlMode(mode){state.controlMode=mode;session.send({type:'mode',mode});return mode;},setShotKind(kind){state.shotKind=kind;session.send({type:'shot-kind',kind});return kind;}};
}
