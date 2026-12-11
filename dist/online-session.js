import {ONLINE_PROTOCOL,roomCode,validRoomCode,validRoomClaim,safeOnlineInput} from './online-protocol.js';
import {ONLINE_DELTA_CAPABILITY,ONLINE_FLOW_CAPABILITY,decodeOnlineDelta} from './online-state-delta.js';
import {defaultHomeClub} from './football-teams.js';

const RESPONSE_TIMEOUT=12000;
const FIRST_SEAT_TIMEOUT=6500;
const HANDSHAKE_TIMEOUT=8000;
const FIRST_ROOM_TIMEOUT=22000;

export async function requestOnlineSeat(code,options={},fetcher=globalThis.fetch,signal,onRetry){
 const cleaned=roomCode(code);
 if(code&&!validRoomCode(cleaned))throw Error('请输入 8 位房间码');
 const label=code?'加入房间':'创建房间',path='/api/online/rooms'+(code?'/'+cleaned+'/join':'');
 const body=JSON.stringify({...options,protocol:ONLINE_PROTOCOL});
 const recoverableSeat=validRoomClaim(options.claim)||!!code&&typeof options.token==='string'&&options.token.length>0;
 for(let attempt=0;;attempt++){
  signal?.throwIfAborted();
  const canRetry=recoverableSeat&&attempt===0;
  const controller=new AbortController();
  const abort=()=>controller.abort(signal.reason);
  signal?.addEventListener('abort',abort,{once:true});
  let response,data,failure;
  const timer=setTimeout(()=>controller.abort(new DOMException(label+'超时，'+(response?'未收完服务器响应':'服务器尚未返回响应')+'，请重试','TimeoutError')),canRetry?FIRST_SEAT_TIMEOUT:RESPONSE_TIMEOUT);
  try{
   response=await fetcher(path,{method:'POST',headers:{'Content-Type':'application/json'},body,signal:controller.signal});
   data=await response.json();
   controller.signal.throwIfAborted();
  }catch{
   signal?.throwIfAborted();
   failure=controller.signal.aborted?controller.signal.reason:Error(response?'联机服务暂未就绪，请稍后重试':label+'连接失败，请检查网络后重试');
  }finally{
   clearTimeout(timer);
   signal?.removeEventListener('abort',abort);
  }
  if(canRetry&&(!response||response.ok&&failure||[502,503,504].includes(response.status))){onRetry?.();continue;}
  if(failure)throw failure;
  if(!response.ok)throw Object.assign(Error(typeof data?.error==='string'?data.error:'房间连接失败'),{status:response.status});
  if(!validRoomCode(data?.code)||!['home','away'].includes(data.team)||(code?data.code!==cleaned:data.team!=='home')||typeof data.token!=='string'||!data.token){
   throw Error('未收到有效的房间席位，请重试');
  }
  return data;
 }
}

export function createOnlineSession(seat,{origin=globalThis.location?.origin,WebSocketClass=globalThis.WebSocket,networkEvents=globalThis,visibilityEvents=globalThis.document}={}){
 let socket=null,stopped=false,retry=null,heartbeat=null,socketTimer=null,attempt=0,firstResolve,firstReject,firstTimer,disconnectSince=null,desiredReady=false,inputSequence=0,lastSnapshotAt=0,lastMessageAt=0,lastPingAt=0,requestSequence=0;const listeners=new Set(),pendingRequests=new Map();
 let timedSnapshotAt=null,timedServerTime=0;
 let receiptTimer=null;
 let lastReadyAt=0;
 let firstConnection=null;
 const session={...seat,connection:'connecting',transportStage:'opening',error:'',room:null,packet:null,latency:0,jitter:0,request(message,inRoom){if(session.connection!=='connected')return Promise.reject(Error('连接尚未就绪'));const id=++requestSequence;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pendingRequests.delete(id);reject(Error('请求超时，请重试'));},8000);pendingRequests.set(id,{resolve,reject,timer,inRoom});if(!session.send({...message,id})){clearTimeout(timer);pendingRequests.delete(id);reject(Error('连接中断'));}});},setReady(value){desiredReady=!!value;sendReady();},subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},send(message){if(socket?.readyState!==1)return false;try{socket.send(JSON.stringify(message));return true;}catch{recover('连接中断，正在重连');return false;}},sendInput(input){const seq=++inputSequence;return session.send({type:'input',...safeOnlineInput(input),seq})?seq:0;},connect(){
  if(stopped)return Promise.reject(Error(session.error||'连接已关闭'));
  if(firstConnection)return firstConnection;
  networkEvents.addEventListener?.('online',networkRestored);
  visibilityEvents?.addEventListener?.('visibilitychange',visibilityRestored);
  firstConnection=new Promise((resolve,reject)=>{firstResolve=resolve;firstReject=reject;});firstTimer=setTimeout(()=>{
  session.error=session.transportStage==='welcome'?'房间状态未响应，请重试连接':'实时连接超时，请检查网络后重试';
  session.close();
 },FIRST_ROOM_TIMEOUT);open();return firstConnection;},close(){if(stopped)return;stopped=true;networkEvents.removeEventListener?.('online',networkRestored);visibilityEvents?.removeEventListener?.('visibilitychange',visibilityRestored);const previous=socket;socket=null;clearTimeout(firstTimer);clearTimeout(socketTimer);clearTimeout(retry);clearInterval(heartbeat);firstTimer=socketTimer=retry=heartbeat=null;rejectPending('连接已关闭');try{previous?.close(1000,'离开页面');}catch{}session.connection='closed';session.transportStage='closed';firstReject?.(Error(session.error||'连接已关闭'));firstResolve=firstReject=null;emit();},leave(){session.send({type:'leave'});session.close();}};
 function emit(){for(const fn of listeners)fn(session);}
 Object.defineProperties(session,{
  opponent:{enumerable:true,get:()=>session.room?.opponent??seat.opponent},
  homeClub:{enumerable:true,get:()=>session.room?.homeClub??seat.homeClub??defaultHomeClub}
 });
 function rejectPending(message){clearTimeout(receiptTimer);receiptTimer=null;for(const request of pendingRequests.values()){clearTimeout(request.timer);request.reject(Error(message));}pendingRequests.clear();}
 function queueReconnect(message){if(stopped)return;clearInterval(heartbeat);clearTimeout(socketTimer);clearTimeout(retry);heartbeat=socketTimer=retry=null;socket=null;rejectPending('同步中断，请在恢复后核对设置');session.connection='reconnecting';session.transportStage='retry';session.error=message;emit();if(stopped)return;if(disconnectSince===null)disconnectSince=Date.now();if(Date.now()-disconnectSince>55000){session.error='未能重新连接，请退出后重新创建房间';session.close();return;}clearTimeout(retry);retry=setTimeout(open,Math.min(5000,500*2**attempt++));}
 function recover(message){const previous=socket;queueReconnect(message);try{previous?.close(4002,'同步中断，重新连接');}catch{}}
 function sendReady(){lastReadyAt=Date.now();session.send({type:'ready',ready:desiredReady});}
 function networkRestored(){
  if(stopped)return;
  if(retry!==null){clearTimeout(retry);open();}
  else if(session.connection==='connected'){
   lastPingAt=0;
   maintain();
  }
 }
 function visibilityRestored(){if(visibilityEvents.visibilityState==='visible')networkRestored();}
 function sampleJitter(snapshot,now){
  if(snapshot?.phase!=='playing'||snapshot.paused||!Number.isFinite(snapshot.time)){timedSnapshotAt=null;return;}
  if(timedSnapshotAt!==null){
   const serverDelta=snapshot.time-timedServerTime;
   // A pass or player switch can broadcast again between scheduled ticks
   // without moving the server clock. It updates play immediately, but
   // neither the packet nor its arrival belongs in the timing sample.
   if(serverDelta===0)return;
   if(serverDelta>0&&now>=timedSnapshotAt){
    const variation=Math.min(150,Math.abs(now-timedSnapshotAt-serverDelta*1000));
    session.jitter+=.15*(variation-session.jitter);
   }
  }
  timedSnapshotAt=now;timedServerTime=snapshot.time;
 }
 function maintain(){if(stopped||session.connection!=='connected')return;const now=Date.now(),packet=session.packet,active=session.room?.started&&!session.room.ended&&packet&&!packet.paused&&!['interval','fulltime'].includes(packet.phase);
  // Some transports enter CLOSING/CLOSED without delivering close. Paused
  // snapshots must not hide a known dead socket behind the silence deadline.
  if(socket?.readyState!==1){if(session.room?.ended){session.error=session.room.reason||'房间已结束';session.close();}else recover('连接中断，正在恢复连接');return;}
  // A WebSocket can remain OPEN after snapshots stop. A normal halftime or
  // shared pause deliberately has no state stream, so only active play uses
  // the snapshot deadline; pong traffic still proves a paused link is alive.
  if(now-lastMessageAt>=12000||active&&now-lastSnapshotAt>=6000){recover('比赛同步中断，正在恢复连接');return;}
  if(desiredReady&&session.room&&!session.room.ended&&now-lastReadyAt>=2000&&
     session.room.seats?.some(player=>player.team===seat.team&&!player.ready))sendReady();
  if(now-lastPingAt>=4000){lastPingAt=now;session.send({type:'ping',at:now});}
 }
 function open(){
  retry=null;
  if(stopped)return;
  lastSnapshotAt=0;timedSnapshotAt=null;
  session.connection=attempt?'reconnecting':'connecting';
  session.transportStage='opening';
  session.error='';
  emit();
  if(stopped)return;
  const readyAtDial=desiredReady;
  try{
   const url=new URL('/api/online/rooms/'+seat.code+'/socket',origin);
   url.protocol=url.protocol==='https:'?'wss:':'ws:';
   socket=new WebSocketClass(url.href,['arena-v2','seat.'+seat.token,ONLINE_DELTA_CAPABILITY,ONLINE_FLOW_CAPABILITY,...(readyAtDial?['ready-v1']:[])]);
  }catch{queueReconnect('实时连接未能打开，正在重试');return;}
  const current=socket;let wireSnapshot=null,stateFlow=false;
  function waitForHandshake(message){
   clearTimeout(socketTimer);
   socketTimer=setTimeout(()=>{if(current===socket&&!stopped)recover(message);},HANDSHAKE_TIMEOUT);
  }
  waitForHandshake('实时连接未响应，正在重试');
  current.onopen=()=>{
   if(current!==socket||stopped||session.transportStage!=='opening')return;
   session.transportStage='welcome';
   waitForHandshake('房间状态未响应，正在重试');
   emit();
  };
  function queueReceipt(){
   if(!stateFlow||receiptTimer!==null||!Number.isSafeInteger(wireSnapshot?.seq))return;
   // Acknowledge the newest decoded state once per 100 ms burst.
   receiptTimer=setTimeout(()=>{
    receiptTimer=null;
    if(current===socket&&Number.isSafeInteger(wireSnapshot?.seq))session.send({type:'snapshot-receipt',seq:wireSnapshot.seq});
   },100);
  }
  socket.onmessage=event=>{if(current!==socket)return;let p;try{p=JSON.parse(event.data);}catch{return;}if(!p||typeof p!=='object'||Array.isArray(p))return;lastMessageAt=Date.now();
   if(p.type==='welcome'){if(p.protocol!==ONLINE_PROTOCOL){session.error='联机版本已更新，请刷新网页';session.close();return;}stateFlow=p.stateFlow===true;clearTimeout(firstTimer);clearTimeout(socketTimer);firstTimer=socketTimer=null;attempt=0;disconnectSince=null;session.connection='connected';session.transportStage='connected';session.error='';session.room=p.room;firstResolve?.(session);firstResolve=firstReject=null;clearInterval(heartbeat);heartbeat=setInterval(maintain,1000);lastPingAt=Date.now();session.send({type:'ping',at:lastPingAt});if(desiredReady||readyAtDial)sendReady();}
   if(p.type==='state'){
    if(p.room){
     session.room=p.room;
     if(!p.room.ended)for(const [id,request] of pendingRequests){
      if(!request.inRoom?.(p.room))continue;
      pendingRequests.delete(id);clearTimeout(request.timer);request.resolve({type:'result',id,ok:true});
     }
    }
    if(session.room?.ended)session.error=session.room.reason||'房间已结束';
    const next=Object.hasOwn(p,'state')?p.state:decodeOnlineDelta(wireSnapshot,p.delta);
    if(next!==null||p.state===null){
     wireSnapshot=next;
     const now=Date.now(),previous=session.packet;sampleJitter(next,now);lastSnapshotAt=now;
     session.packet=next?{...next,teamSheets:next.teamSheets??previous?.teamSheets,discipline:next.discipline??previous?.discipline}:null;
     queueReceipt();
    }
   }
   if(p.type==='result'){const request=pendingRequests.get(p.id);if(request){pendingRequests.delete(p.id);clearTimeout(request.timer);if(p.ok)request.resolve(p);else request.reject(Error(p.error||'设置未能保存'));}}
   if(p.type==='pong'&&Number.isFinite(p.at))session.latency=Math.max(0,Math.round(Date.now()-p.at));emit();
  };
  socket.onerror=()=>{};
  socket.onclose=event=>{if(current!==socket||stopped)return;if([4001,4004,1008].includes(event.code)||session.room?.ended){session.error=event.reason||session.error||'房间已结束';session.close();return;}queueReconnect('连接中断，正在重连');};
 }
 return session;
}
