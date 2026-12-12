import {buildEditorialCover} from './editorial-cover.js';
import {buildExperienceHub,shouldOpenExperienceHub} from './experience-hub.js';
import {loadVisitorSettings,saveVisitorSettings} from './visitor-settings.js';
import {setMatchPanel} from './match-panel.js';

clearTimeout(arenaBootstrapDeadline);
const initial=new URLSearchParams(location.search);
let storage;
try{storage=window.localStorage;}catch{}
const preferences=loadVisitorSettings(storage);
let night=initial.get('night')==='1';
let arena, loading, pendingMode;
let lobby, lobbyPromise, pendingOnline, stopWatchingOnline;
const body=document.body;
const overlay=document.getElementById('loading');
const status=document.getElementById('load-status');
const actions=document.getElementById('load-actions');
const retryButton=document.getElementById('load-retry');
const matchDialog=document.getElementById('match-dialog');
const onlineStatus=document.getElementById('online-scene-status');
const onlineRetry=document.getElementById('online-scene-retry');
const inviteStartup=document.getElementById('invite-startup');
// Reload a partially constructed WebGL scene in a fresh document, returning
// to the chosen activity. The retry belongs only to this history entry.
const retry=history.state?.arenaRetry;
if(retry){
 const state={...history.state};
 delete state.arenaRetry;
 history.replaceState(state,'');
}

function retryScene(){
 if(body.dataset.startup!=='error')return;
 body.dataset.startup='loading';
 try{history.replaceState({...history.state,arenaRetry:{mode:pendingMode??null}},'');}catch{}
 location.reload();
}

function showOnlineScene(message='',failed=false){
 onlineStatus.textContent=message;
 onlineStatus.hidden=!message;
 onlineRetry.hidden=!failed;
}

function releasePendingOnline(session){
 if(pendingOnline!==session)return;
 stopWatchingOnline?.();
 stopWatchingOnline=null;
 pendingOnline=null;
 showOnlineScene();
}

function startPendingOnline(){
 const session=pendingOnline;
 if(!session||lobby?.session!==session)return;
 if(session.room?.ended||session.connection==='closed'){releasePendingOnline(session);return;}
 if(!arena||session.connection!=='connected'||!matchDialog.open||matchDialog.dataset.panel!=='online')return;
 releasePendingOnline(session);
 arena.startOnline(session);
}

function prepareOnline(session){
 releasePendingOnline(pendingOnline);
 pendingOnline=session;
 stopWatchingOnline=session.subscribe(startPendingOnline);
 pendingMode=undefined;
 if(arena){startPendingOnline();return;}
 if(body.dataset.startup==='error'){
  showOnlineScene('球场暂未加载。房间仍可使用，可以重新加载后返回。',true);
  return;
 }
 showOnlineScene('正在准备三维球场，双方加载完成后开球。');
 enter();
}

function warmOnlineScene(){
 if(!arena&&!loading)preloadArenaModules();
}

function getOnlineLobby(){
 return lobbyPromise??=Promise.all([import('./online-lobby.js'),import('./football-teams.js')]).then(([{buildOnlineLobby},{loadMatchOptions}])=>{
  lobby=buildOnlineLobby({
   getOptions:()=>arena?.getMatchSettings()??loadMatchOptions(storage),
   onOpen:()=>{setMatchPanel('online');queueMicrotask(startPendingOnline);},
   onEnter:prepareOnline,
   onPreparingMatch:warmOnlineScene,
   onRelease:releasePendingOnline
  });
  return lobby;
 });
}

function openOnline(){
 if(arena){arena.enter('online');return;}
 pendingMode=undefined;
 setMatchPanel('online');
 matchDialog.dataset.sceneShell='true';
 document.getElementById('online-lobby').hidden=false;
 if(!matchDialog.open)matchDialog.showModal();
 inviteStartup.hidden=true;
 if(lobby){lobby.open();return;}
 showOnlineScene('正在准备联机房间…');
 document.getElementById('online-create').disabled=true;
 document.getElementById('online-join').disabled=true;
 getOnlineLobby().then(current=>{
  showOnlineScene();
  if(matchDialog.open)current.open();
 }).catch(()=>showOnlineScene('暂未能打开联机房间，请重新加载后重试。',true));
}

function prepareArenaStyle(){
 const sheet=document.getElementById('arena-ui-styles');
 if(sheet?.media==='print')sheet.media='all';
 if(!window.arenaStylesReady)return Promise.resolve();
 let timer;
 return Promise.race([
  window.arenaStylesReady,
  new Promise(resolve=>{timer=setTimeout(()=>resolve(false),22000);})
 ]).then(loaded=>{if(!loaded)throw Error('场馆样式下载失败或超时');}).finally(()=>clearTimeout(timer));
}

function isWalkMode(mode){
 return mode==='explore'||mode==='guided'||mode==='guided-pitch';
}

function enter(mode){
 if(mode)pendingMode=mode;
 if(arena){
  if(pendingMode)arena.enter(pendingMode);
  pendingMode=undefined;
  return;
 }
 if(loading){
  if(body.dataset.startup==='error')queueMicrotask(retryScene);
  else if(body.dataset.startup==='home')body.dataset.startup='loading';
  return;
 }
 body.dataset.startup='loading';
 actions.hidden=false;
 retryButton.hidden=true;
 status.textContent=history.state?.arenaVisitRetried?'网络较慢，正在重新下载场馆…':'正在下载场馆与三维引擎…';
 preloadArenaModules();
 preloadMobileLighting(night);
 let openedVisit;
 let sceneDeadline;
 const dependencies=Promise.all([import(arenaModules[0]).catch(cause=>{throw new Error('场馆脚本或三维引擎下载失败',{cause});}),getOnlineLobby(),prepareArenaStyle()]);
 loading=Promise.race([dependencies,new Promise((_,reject)=>{
  sceneDeadline=setTimeout(()=>reject(Error('场馆脚本或三维引擎下载超过 35 秒')),35000);
 })]).finally(()=>clearTimeout(sceneDeadline))
  .then(([{startArena},sharedLobby])=>{
   const onlineStart=!!pendingOnline;
   const visitorStart=!onlineStart&&!initial.has('experience')&&(
    isWalkMode(pendingMode)||!pendingMode&&(initial.has('place')||initial.has('view')||initial.has('tour'))
   );
   // A visitor can change their mind or return to the cover during downloads.
   // Resolve the opening camera only once the scene is ready to draw.
   const openVisit=api=>{
    if(hub.active||pendingOnline||!isWalkMode(pendingMode))return;
    openedVisit=pendingMode;
    api.enter(openedVisit);
   };
   return startArena({hub,initial,nightAtStart:night,sharedLobby,onlineStart,visitorStart,openVisit});
  })
  .then(api=>{
   arena=api;
   if(openedVisit===pendingMode)pendingMode=undefined;
   const applied=arena.getSettings();
   if(applied.quality!==preferences.quality)arena.setQuality(preferences.quality);
   if(applied.night!==night)arena.setEnvironment(night);
   body.dataset.startup='ready';
   if(history.state?.arenaVisitRetried){
    const state={...history.state};delete state.arenaVisitRetried;
    try{history.replaceState(state,'');}catch{}
   }
   overlay.classList.add('finished');
   delete matchDialog.dataset.sceneShell;
   actions.hidden=true;
   status.textContent='场景已就绪';
   if(pendingOnline)showOnlineScene('球场已加载，正在等待连接恢复。');
   startPendingOnline();
   if(pendingMode&&!hub.active)enter();
  })
  .catch(error=>{
   console.error('Arena loading failed',error);
   const message=error?.message||'';
   if(message.startsWith('场馆脚本或三维引擎下载')&&retryArenaVisit())return;
   body.dataset.startup='error';
   document.getElementById('load-title').textContent='球场暂未加载';
   status.textContent=/^(场馆|当前浏览器未能启用)/.test(message)?message+'。可重新加载。':'场景加载失败。可以重新加载，或返回大厅。';
   actions.hidden=false;
   retryButton.hidden=false;
   if(pendingOnline)showOnlineScene('球场暂未加载。房间仍可使用，可以重新加载后返回。',true);
  });
}

buildEditorialCover();
const hub=buildExperienceHub({
 getSettings:()=>arena?.getSettings()||{night,quality:preferences.quality},
 onOpen:()=>arena?.pauseForHub(),
 onClose:(state,action)=>{if(state)arena.resumeFromHub(state);else if(!action)enter();},
 onExplore:()=>enter('explore'),
 onGuidedTour:()=>enter('guided'),
 onPitchTour:()=>enter('guided-pitch'),
 onTraining:()=>enter('training'),
 onMatch:()=>enter('play'),
 onOnline:openOnline,
 onEntrance:()=>enter('tour'),
 onEnvironment:value=>{
  night=value;
  if(arena){arena.setEnvironment(value);return;}
  const url=new URL(location.href);
  if(night)url.searchParams.set('night','1');
  else url.searchParams.delete('night');
  history.replaceState(null,'',url);
 },
 onQuality:value=>{
  if(arena){arena.setQuality(value);return;}
  preferences.quality=value;
  saveVisitorSettings(storage,preferences);
 }
});

document.getElementById('load-home').onclick=()=>{
 pendingMode=undefined;
 if(body.dataset.startup==='loading')body.dataset.startup='home';
 hub.open();
};
retryButton.onclick=retryScene;
document.getElementById('match-dialog-close').onclick=()=>matchDialog.close();
onlineRetry.onclick=()=>{
 const url=new URL(location.href);
 if(lobby?.session&&!lobby.session.room?.ended)url.searchParams.set('room',lobby.session.code);
 location.replace(url.href);
};
matchDialog.addEventListener('close',()=>{
 if(!arena&&!matchDialog.open&&matchDialog.dataset.sceneShell==='true'){
  body.dataset.startup='home';
  hub.open();
 }
});
if(retry?.mode==='online')openOnline();
else if(retry)enter(retry.mode);
else if(initial.has('room'))openOnline();
else if(shouldOpenExperienceHub(initial)){
 body.dataset.startup='home';
 hub.open();
}else enter(initial.get('experience')==='football'?'play':initial.get('experience')==='training'?'training':undefined);
