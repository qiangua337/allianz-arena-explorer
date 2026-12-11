import {trainingDrills} from './football-training.js';
import {createTrainingRecords,trainingRecordText} from './training-records.js';
import {buildOnlineLobby} from './online-lobby.js';
import {setMatchPanel} from './match-panel.js';
import {buildPlayableMatch} from './playable-match.js';
import {buildMatchdayCrowd} from './matchday-crowd.js';
import {createLazyCrowd} from './lazy-crowd.js';
import {buildEntrancePlayers} from './entrance-players.js';
import {buildPlayerStudio} from './player-studio.js';
import {createMatchdayAudio} from './matchday-audio.js';
import {entranceSample,ENTRANCE_DURATION} from './matchday-route.js';
import {buildMatchdaySet} from './matchday-set.js';
import {homeXI,awayXI,substitutes} from './matchday-roster.js';
import {buildMatchSetup} from './football-setup.js';
import {matchClubs} from './football-teams.js';
import {writeHudProperty,writeHudAttribute,writeHudDataset} from './hud-write.js';

const ONLINE_ACTOR_WAIT=4000;

export function buildMatchdayExperience({scene,stadium,onBegin,onPose,onFinish,onExit,onPause,onPrepare,onApplyQuality,onVisitBench,onGameCamera,onGameView,onReadGameInput,onInputInterrupted,getGameRenderCamera,toast,sharedLobby,reducedMotion=false,mobile=false}){
 const $=id=>document.getElementById(id),dialog=$('match-dialog'),panel=$('match-controls'),crowd=createLazyCrowd(()=>buildMatchdayCrowd(stadium.bowl,stadium.seatPositions,{mobile,reducedMotion})),players=buildEntrancePlayers(scene,{mobile});
 let active=false,cinematic=false,paused=false,pending=false,time=0,playerSeconds=0,worldTime=0,uiClock=0,visualClock=0,redraw=false,token=0,lastCountdown=-1,roared=false,steps=0,stepDistance=0,lastPosition=null,lastGamePaused=null;
 const setting=buildMatchdaySet(stadium.bowl,stadium.matchBall);
 if(players.preview)buildPlayerStudio(players.preview);
 let storage;try{storage=globalThis.localStorage;}catch{}const setup=buildMatchSetup(storage),trainingRecords=createTrainingRecords(storage),recordLines=new Map();
 let lastYaw=0,rosterWasPaused=false,lastCheer=-10,lastEntrancePoseAt=0;
 let matchActors='';
 for(const[team,title,xi]of [['home','FC BAYERN',homeXI],['away','DORTMUND',awayXI]]){const section=document.createElement('section'),heading=document.createElement('h3');heading.textContent=title;section.append(heading);for(const player of [...xi,...substitutes.filter(p=>p.team===team)]){const row=document.createElement('div'),number=document.createElement('b'),name=document.createElement('span');row.className='roster-player';number.textContent=player.player.number;name.textContent=player.player.name+(player.keeper?' · GK':'')+(player.role==='substitute'?' · 替补':'');row.append(number,name);section.append(row);}$('match-roster-content').append(section);}
 const audio=createMatchdayAudio({onState:state=>{document.body.dataset.matchSound=state.state;$('match-volume').value=String(Math.round(state.volume*100));$('match-mute').setAttribute('aria-pressed',String(state.muted));$('match-mute').setAttribute('aria-label',state.state==='unavailable'?'重试加载看台声':state.muted?'开启看台声':'静音看台声');const labels={loading:'声浪加载中',unavailable:'声音未加载 · 点击重试',playing:'看台声浪',muted:'已静音',paused:'声音已暂停',off:'声音已关闭'};$('match-audio-status').textContent=labels[state.state]||'看台声浪';}});
 const game=buildPlayableMatch({scene,stadium,players,audio,mobile,toast,trainingRecords,onCamera:onGameCamera,onView:onGameView,onReadGameInput,onInputInterrupted,getRenderCamera:getGameRenderCamera,onPause:setPaused,onRestart:()=>start(false,true,game.network,game.training),onExit:exit,onChangeMatch:()=>{const training=game.training;exit();launch(training?'training':undefined);},onCheer:cheer,onCrowdReaction:intensity=>{if(!game.training)crowd.react(worldTime,intensity);}});
 const onlineLobby=sharedLobby??buildOnlineLobby({getOptions:()=>setup.options,onOpen:()=>setPanel('online'),onEnter:session=>start(false,true,session),toast});
 function pausedNow(){return game.active?game.state.paused:paused;}
 function cheer(){if(game.training||!active||pending||pausedNow()||worldTime-lastCheer<1.5)return false;lastCheer=worldTime;audio.cheer();crowd.react(worldTime,1);return true;}
 function renderUI(){
  const stopped=pausedNow(),sample=entranceSample(time,{reducedMotion}),state=!active?'off':pending?'loading':stopped?'paused':game.active?game.state.phase:cinematic?sample.phase:'free';
  const ball=stadium.matchBall?.position;
  writeHudProperty(document.body.dataset,'matchBall',ball?[ball.x,ball.y,ball.z].map(n=>n.toFixed(3)).join(','):'');
  // The entrance controls remain mounted during matches. Unchanged hidden
  // labels and body selectors must not invalidate style on every HUD tick.
  writeHudDataset(document.body,{matchday:state,matchActors:active?matchActors:'',matchProgress:(time/ENTRANCE_DURATION).toFixed(3),matchCrowd:active?crowd.count:0,matchCrowdNear:active?crowd.nearCount:0,matchCrowdVisitors:active?crowd.visitorCount:0,matchCrowdAsset:crowd.assetState,matchAudioSeconds:audio.duration.toFixed(2),matchPlayers:active?players.positions:''});
  for(const [name,value] of [['match-cinematic',active&&cinematic],['match-free',active&&!cinematic],['match-paused',stopped]])if(document.body.classList.contains(name)!==value)document.body.classList.toggle(name,value);
  writeHudProperty($('match-status'),'textContent',pending?'正在准备入场体验':stopped?'体验已暂停':cinematic?sample.label:'比赛日 · 自由漫游');
  writeHudProperty($('match-pause'),'textContent',stopped?'继续':'暂停');writeHudAttribute($('match-pause'),'aria-label',stopped?'继续入场体验':'暂停入场体验');writeHudProperty($('match-pause'),'hidden',!cinematic&&!stopped);
  writeHudProperty($('match-skip'),'textContent',cinematic?'结束跟随':'跟队入场');writeHudAttribute($('match-skip'),'aria-label',cinematic?'结束跟随，留在当前位置':'选择跟队入场');writeHudProperty($('match-cheer'),'hidden',cinematic);
  writeHudProperty($('match-progress-fill').style,'width',(time/ENTRANCE_DURATION*100)+'%');writeHudProperty($('match-countdown'),'hidden',!active||!cinematic||pending||stopped||!sample.countdown);writeHudProperty($('match-countdown'),'textContent',sample.countdown||'');writeHudProperty($('match-level'),'value',audio.level);
 }
 function setPanel(panel){
  setMatchPanel(panel);
  if(panel==='training')for(const [id,line] of recordLines){
   const text=trainingRecordText(id,trainingRecords.get(id));
   writeHudProperty(line,'textContent',text);writeHudProperty(line,'hidden',!text);
  }
 }
 for(const button of document.querySelectorAll('[data-match-tab]'))button.onclick=()=>{if(button.dataset.matchTab==='online')onlineLobby.open();else setPanel(button.dataset.matchTab);};
 function launch(panel){const explicit=['training','play','online','tour'].includes(panel),room=onlineLobby.session||new URLSearchParams(location.search).has('room');const selected=explicit?panel:room?'online':'play';setPanel(selected);setup.refresh();dialog.showModal();if(selected==='online')onlineLobby.open();}
 for(const drill of trainingDrills){
  const button=document.createElement('button'),record=document.createElement('p');
  button.className='training-course';button.type='button';button.dataset.trainingDrill=drill.id;
  button.innerHTML='<small>'+({free:'01 / BALL CONTROL',passing:'02 / PASS & MOVE',shooting:'03 / FINISHING'}[drill.id])+'</small><b>'+drill.title+'</b><p>'+drill.description+'</p><span aria-hidden="true">↗</span>';
  record.className='training-course-record';record.hidden=true;recordLines.set(drill.id,record);
  button.append(record);button.onclick=()=>start(false,true,null,drill.id);$('training-courses').append(button);
 }
 async function start(automatic=false,play=false,network=null,training=null){training=!network&&trainingDrills.some(d=>d.id===training)?training:null;const id=++token;if(game.active)game.exit(!!network&&game.network===network);active=true;cinematic=automatic;paused=false;lastGamePaused=null;pending=true;time=automatic?0:ENTRANCE_DURATION;playerSeconds=automatic?0:200;lastCountdown=-1;roared=false;stepDistance=0;lastPosition=null;panel.hidden=false;document.body.classList.add('match-active');crowd.setEnabled(!training);setting.setEnabled(!training);stadium.setMatchday?.(!training);players.root.visible=false;players.reset();
  lastEntrancePoseAt=0;
  matchActors='loading';
  const options={...setup.options,...(training?{training}:{}),...(network?{opponent:network.opponent,homeClub:network.homeClub,difficulty:'regular'}:{})};
  const {home,away}=play?matchClubs(options.homeClub,options.opponent):matchClubs();
  const sound=audio.start({ambience:!training});
  const audience=training?null:crowd.prepare().catch(()=>false);
  const playerPreparation=players.prepare({staged:!!network});
  const isCurrent=()=>active&&id===token;
  dialog.close();onBegin?.({cinematic:automatic,playing:play});
  if(play){game.start(options,network);game.useCompactPlayers(false);}
  if(automatic)onPose?.(entranceSample(0,{reducedMotion}),{instant:true});
  renderUI();
  const soundUnavailable=()=>{if(isCurrent())toast?.('声景暂未加载，可点击声音按钮重试；画面仍可继续体验。');};
  sound.then(loaded=>{if(!loaded)soundUnavailable();},soundUnavailable);

  if(network){
   crowd.setOpponent(away);
   onApplyQuality?.(crowd.root);onApplyQuality?.(game.root);
   audience?.then(ready=>{if(!ready&&isCurrent())toast?.('观众贴图暂未载入，先显示轻量形象。');});
   const detailed=playerPreparation.then(()=>{
    if(!isCurrent())return false;
    players.setOpponent(away.id,home.id);onApplyQuality?.(players.root);
    return true;
   }).catch(()=>false);
   let timer;
   const ready=await Promise.race([detailed,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),ONLINE_ACTOR_WAIT);})]);
   clearTimeout(timer);
   if(!isCurrent())return;
   matchActors=ready?'full':'compact';pending=false;
   if(!ready){
    game.useCompactPlayers(true);
    toast?.('先用流畅球员模型开球，完整模型就绪后自动切换。');
    detailed.then(loaded=>{
     if(!loaded||!isCurrent())return;
     game.useCompactPlayers(false);matchActors='full';renderUI();
    });
   }
   game.ready();renderUI();
   return;
  }

  try{
   const [,crowdReady]=await Promise.all([playerPreparation,audience??true]);
   if(!isCurrent())return;
   players.setOpponent(away.id,home.id);crowd.setOpponent(away);
   if(!crowdReady)toast?.('观众贴图暂未载入，先显示轻量形象；重新开球可重试。');
   await onPrepare?.(players.root);
   if(!isCurrent())return;
   if(!training)await onPrepare?.(crowd.root);
   if(!isCurrent())return;
   if(play)await onPrepare?.(game.root);
   if(!isCurrent())return;
   matchActors='full';pending=false;
   if(play)game.ready();
  }catch{
   if(!isCurrent())return;
   matchActors='failed';pending=false;
   toast?.('球员模型未加载，请检查网络后重试。');if(play)game.fail();
  }
  renderUI();
 }
 function finish(){if(!active||game.active)return;time=ENTRANCE_DURATION;playerSeconds=Math.max(playerSeconds,ENTRANCE_DURATION);cinematic=false;paused=false;onPose?.(entranceSample(time,{reducedMotion}),{instant:true});audio.setPaused(false);if(!roared){roared=true;audio.cheer();}onFinish?.();renderUI();}
 function setPaused(value){if(!active)return;paused=value;if(game.active)game.setPaused(value);const stopped=pausedNow();audio.setPaused(stopped);lastGamePaused=game.active?stopped:null;onPause?.(stopped);renderUI();}
 function stopFollowing(){if(!cinematic)return;cinematic=false;paused=false;audio.setPaused(false);onFinish?.({manual:true});renderUI();}
 function exit(){if(!active){dialog.close();return;}token++;game.exit();onlineLobby.reset();active=false;cinematic=false;paused=false;pending=false;audio.stop();crowd.setEnabled(false);setting.setEnabled(false);stadium.setMatchday?.(false);players.root.visible=false;panel.hidden=true;$('match-countdown').hidden=true;document.body.classList.remove('match-active','match-cinematic','match-free','match-paused');onExit?.();renderUI();}
 function update(dt,position,yaw,input={},visualFrame=true){redraw=false;if(!active)return;if(game.active){
   // Keep processing authoritative packets and input heartbeats during a pause,
   // but freeze the soundscape and audience on both devices, including halftime.
   game.update(dt,{...input,yaw:input.yaw??yaw},position,visualFrame);const stopped=pausedNow();if(stopped!==lastGamePaused){lastGamePaused=stopped;audio.setPaused(stopped);onPause?.(stopped);renderUI();}
   if(!stopped){worldTime+=Math.min(dt,.25);audio.update(position,yaw,dt);if(visualFrame&&!game.training)crowd.update(worldTime,position);visualClock+=dt;if(visualClock>1/24){visualClock=0;redraw=true;}}
   uiClock+=dt;if(uiClock>(stopped?1:.1)){uiClock=0;renderUI();}return;
  }
  if(!paused){
   worldTime+=Math.min(dt,.25);if(!pending)playerSeconds+=Math.min(dt,.25);
   visualClock+=dt;if(visualFrame&&visualClock>=1/24){visualClock%=1/24;redraw=true;}
   let entrance=null;
   if(cinematic&&!pending){
    time=Math.min(ENTRANCE_DURATION,time+Math.min(dt,.25));
    entrance=entranceSample(time,{reducedMotion});
    if(visualFrame){
     onPose?.(entrance,{dt:time-lastEntrancePoseAt});
     lastEntrancePoseAt=time;
    }
    if(entrance.countdown!==lastCountdown){lastCountdown=entrance.countdown;audio.cue(entrance.countdown);}
    if(entrance.reveal>.57&&!roared){roared=true;audio.cheer();}
    if(entrance.finished)finish();
   }
   setting.update(dt);
   if(visualFrame){
    crowd.update(worldTime,position);
    const inTunnel=position.x>-72.8&&position.x<-40.4&&Math.abs(position.z)<2.5&&position.y<4;
    players.root.visible=players.ready&&!pending&&(inTunnel||stadium.root.visible&&stadium.bowl.visible)&&Math.hypot(position.x,position.z)<110&&position.y<10;
    if(players.root.visible)players.update(playerSeconds,worldTime,position);
   }
   const walked=lastPosition?Math.hypot(position.x-lastPosition.x,position.z-lastPosition.z):0,moving=entrance?entrance.moving:walked>.003;
   if(walked<2&&moving)stepDistance+=walked;if(stepDistance>.79){stepDistance%=.79;audio.footstep(steps++);}lastPosition={x:position.x,y:position.y,z:position.z};lastYaw=yaw;$('match-kick').hidden=cinematic||!setting.nearBall(position);audio.update(position,yaw,dt);
  }
  uiClock+=dt;if(uiClock>.1){uiClock=0;renderUI();}
 }
 $('matchday-launch').onclick=launch;$('match-dialog-close').onclick=()=>dialog.close();$('match-start').onclick=()=>start(true);$('match-play').onclick=()=>start(false,true);$('match-manual').onclick=()=>start(false);$('match-pause').onclick=()=>setPaused(!pausedNow());$('match-skip').onclick=()=>cinematic?stopFollowing():launch('tour');$('match-cheer').onclick=cheer;$('match-exit').onclick=exit;$('match-volume').oninput=e=>audio.setVolume(Number(e.target.value)/100);$('match-mute').onclick=()=>{if(audio.state==='unavailable')audio.start().then(()=>{if(pausedNow())audio.setPaused(true);});else audio.setMuted(!audio.muted);};
 $('match-more').onclick=()=>{const expanded=panel.classList.toggle('expanded');$('match-more').setAttribute('aria-expanded',String(expanded));};$('match-lineups').onclick=()=>{rosterWasPaused=paused;setPaused(true);$('match-roster-dialog').showModal();};$('match-roster-dialog').addEventListener('close',()=>{if(!rosterWasPaused)setPaused(false);});$('match-roster-close').onclick=()=>$('match-roster-dialog').close();$('match-kick').onclick=()=>{if(lastPosition)setting.kick(lastPosition,lastYaw);};
 $('match-visit-bench').onclick=()=>{$('match-roster-dialog').close();stopFollowing();onVisitBench?.();};
 return{
  projectGamePenalty:game.projectPenalty,nudgeGamePenaltyAim:game.nudgePenaltyAim,centerGamePenaltyAim:game.centerPenaltyAim,quickPenaltyDirection:game.quickPenaltyDirection,
  cullCrowd:crowd.cull,get crowdSubmitted(){return crowd.submittedCount;},get crowdBatches(){return crowd.submittedBatches;},
  launch,start,exit,finish,stopFollowing,update,setPaused,cheer,get setupOptions(){return setup.options;},setQuality:crowd.setQuality,night:crowd.night,startReplay:game.startReplay,endReplay:game.endReplay,get gameReplaying(){return game.replaying;},kick:(position,yaw)=>active&&!game.active&&setting.kick(position,yaw),gameAction:game.action,beginGameCharge:game.beginCharge,releaseGameCharge:game.releaseCharge,cycleGameCamera:game.cycleCamera,cycleShotKind:game.cycleShotKind,setGameView:game.setView,showGameHelp:game.showHelp,showTeam:game.showTeam,restartGame:()=>game.network?game.network.send({type:'rematch'}):start(false,true,null,game.training),get training(){return game.active?game.training:null;},get online(){return !!game.network;},get onlineRoom(){return game.network?.code||onlineLobby.session?.code||'';},flushGameInput:()=>game.flushInput(),clearGameInput:game.clearInput,get playing(){return active&&game.active;},get gameView(){return game.view;},get gameCamera(){return game.camera;},get gameState(){return game.state;},get active(){return active;},get cinematic(){return active&&cinematic;},get paused(){return pausedNow();},isAnimating:()=>game.replaying||active&&!pausedNow()&&(game.active||cinematic&&!pending||setting.isAnimating()||redraw&&(players.root.visible||stadium.root.visible&&stadium.bowl.visible))
 };
}
