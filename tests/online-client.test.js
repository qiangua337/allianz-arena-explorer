import test from 'node:test';
import assert from 'node:assert/strict';
import {createOnlineSession,createOnlineSimulation,requestOnlineSeat} from '../dist/online-client.js';
import {createFootballSimulation} from '../dist/football-simulation.js';
import {packOnlineState} from '../dist/online-protocol.js';
import {ONLINE_DELTA_CAPABILITY,ONLINE_FLOW_CAPABILITY,encodeOnlineDelta} from '../dist/online-state-delta.js';
class FakeSocket{static instances=[];constructor(url,protocols){this.url=url;this.protocols=protocols;this.readyState=1;this.messages=[];FakeSocket.instances.push(this);}send(data){this.messages.push(JSON.parse(data));}close(code=1000,reason=''){this.readyState=3;this.onclose?.({code,reason});}message(data){this.onmessage?.({data:JSON.stringify(data)});}}
const seat={code:'ABCD2345',team:'away',token:'test-only-seat-credential',opponent:'madrid'};
const room={code:seat.code,started:true,ended:false,seats:[{team:'home',connected:true,ready:true},{team:'away',connected:true,ready:true}]};
test('credentials stay in the WebSocket handshake, readiness survives an automatic reconnect, and old messages do not take over the replacement socket',async t=>{t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});FakeSocket.instances=[];const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});try{const promise=session.connect(),first=FakeSocket.instances[0];assert.equal(new URL(first.url).search,'');assert.ok(first.protocols.includes('seat.'+seat.token));first.message({type:'welcome',protocol:2,room});await promise;session.setReady(true);first.close(1006);assert.equal(session.connection,'reconnecting');t.mock.timers.tick(501);const next=FakeSocket.instances[1];assert.ok(next.protocols.includes('ready-v1'));next.message({type:'welcome',protocol:2,room});assert.equal(session.connection,'connected');assert.ok(next.messages.some(p=>p.type==='ready'&&p.ready));first.message({type:'state',room:{...room,ended:true}});assert.equal(session.room.ended,false);}finally{session.close();}});
test('a replaced seat closes rather than repeatedly reconnecting and kicking the other device',async()=>{FakeSocket.instances=[];const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket}),promise=session.connect(),socket=FakeSocket.instances[0];socket.message({type:'welcome',protocol:2,room});await promise;socket.close(4001,'席位已在别处连接');assert.equal(session.connection,'closed');assert.equal(session.error,'席位已在别处连接');});
test('online client submits bounded input without advancing its own score, clock or free-ball physics, and freezes immediately on disconnect',()=>{const sim=createFootballSimulation({humanTeams:['home','away'],opponent:'madrid'});for(let i=0;i<240;i++)sim.update(1/60);const sent=[],listeners=new Set(),session={...seat,room,packet:packOnlineState(sim.state),connection:'connected',subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},sendInput(input){sent.push(input);},send(p){sent.push(p);return true;},setReady(v){sent.push({ready:v});},leave(){}};const client=createOnlineSimulation(session),ball={...client.state.ball},time=client.state.elapsed;for(let i=0;i<60;i++)client.update(1/60,{x:1,z:1});assert.deepEqual(client.state.ball,ball);assert.equal(client.state.elapsed,time);assert.equal(client.state.controlledId,'away-1');assert.ok(sent.length<=21);assert.ok(sent.every(i=>Math.hypot(i.x,i.z)<=1));session.connection='reconnecting';for(const fn of listeners)fn();assert.equal(client.state.paused,true);assert.equal(client.action('shoot'),false);client.ready();assert.deepEqual(sent.at(-1),{ready:true});client.dispose();});
test('room errors distinguish bad codes, full rooms, and join or create network failures',async()=>{
 let calls=0;
 await assert.rejects(requestOnlineSeat('bad',{},()=>{calls++;}),/8 位/);
 assert.equal(calls,0);
 await assert.rejects(requestOnlineSeat('ABCD2345',{},async()=>({ok:false,json:async()=>({error:'房间已满'})})),/房间已满/);
 const fail=async()=>{throw Error('network');};
 await assert.rejects(requestOnlineSeat('',{},fail),/创建房间连接失败/);
 await assert.rejects(requestOnlineSeat('ABCD2345',{},fail),/加入房间连接失败/);
 await assert.rejects(requestOnlineSeat('',{},async()=>({ok:true,json:async()=>null})),/未收到有效的房间席位/);
});

test('the join deadline still applies after receiving response headers',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const request=requestOnlineSeat('ABCD2345',{},async(_url,{signal})=>({
  ok:true,json:()=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
 }));
 await Promise.resolve();
 const failure=assert.rejects(request,{name:'TimeoutError',message:/加入房间超时/});
 t.mock.timers.tick(12001);
 await failure;
});

test('a cancelled room request aborts the transfer without relabelling it as a timeout',async()=>{
 const controller=new AbortController();
 let actualSignal;
 const request=requestOnlineSeat('',{},(_url,{signal})=>{
  actualSignal=signal;
  return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 },controller.signal);
 const failure=assert.rejects(request,{name:'AbortError'});
 controller.abort();
 await failure;
 assert.equal(actualSignal.aborted,true);
});

test('a slow create request replays the same claim once, including after the headers arrive',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const afterHeaders of [false,true]){
  const bodies=[],stages=[];
  const options={teamChoice:true,claim:'f'.repeat(32)};
  const created={...seat,team:'home'};
  const request=requestOnlineSeat('',options,async(_url,{signal,body})=>{
   bodies.push(body);
   if(bodies.length===2)return{ok:true,json:async()=>created};
   const stalled=()=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
   return afterHeaders?{ok:true,json:stalled}:stalled();
  },undefined,()=>stages.push('retry'));
  await Promise.resolve();
  t.mock.timers.tick(6501);
  assert.equal(await request,created);
  assert.deepEqual(stages,['retry']);
  assert.deepEqual(bodies,[bodies[0],bodies[0]]);
  assert.equal(JSON.parse(bodies[0]).claim,options.claim);
 }
});

test('an explicit create error and a cancelled create do not launch a second request',async()=>{
 const options={claim:'a'.repeat(32)},controller=new AbortController();
 let calls=0;
 const fail=requestOnlineSeat('',options,async()=>{calls++;return {ok:false,status:426,json:async()=>({error:'请刷新网页'})};});
 await assert.rejects(fail,{message:'请刷新网页',status:426});
 const cancelled=requestOnlineSeat('',options,(_url,{signal})=>{
  calls++;
  return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 },controller.signal);
 controller.abort();
 await assert.rejects(cancelled,{name:'AbortError'});
 assert.equal(calls,2);
});

test('a guest claim or an existing seat retries a lost room response with the same credentials',async()=>{
 for(const options of [{claim:'b'.repeat(32)},{token:seat.token}]){
  const bodies=[];
  const result=await requestOnlineSeat(seat.code,options,async(_url,{body})=>{
   bodies.push(JSON.parse(body));
   if(bodies.length===1)return{ok:true,json:async()=>{throw Error('incomplete response');}};
   return{ok:true,json:async()=>seat};
  });
  assert.equal(result,seat);
  assert.deepEqual(bodies,[{...options,protocol:2},{...options,protocol:2}]);
 }
});

test('a room endpoint cannot silently change the requested room or return the away seat on create',async()=>{
 const fetchSeat=async()=>({ok:true,json:async()=>seat});
 await assert.rejects(requestOnlineSeat('M4RT9J8K',{},fetchSeat),/有效的房间席位/);
 await assert.rejects(requestOnlineSeat('',{},fetchSeat),/有效的房间席位/);
});

test('one session opens one socket and a foreground mobile tab wakes only a pending reconnect',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const documentEvents=new EventTarget();
 documentEvents.visibilityState='hidden';
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket,visibilityEvents:documentEvents});
 try{
  const ready=session.connect();
  assert.equal(session.connect(),ready);
  const first=FakeSocket.instances[0];
  first.message({type:'welcome',protocol:2,room});await ready;
  first.close(1006);
  documentEvents.dispatchEvent(new Event('visibilitychange'));
  assert.equal(FakeSocket.instances.length,1);
  documentEvents.visibilityState='visible';
  documentEvents.dispatchEvent(new Event('visibilitychange'));
  assert.equal(FakeSocket.instances.length,2);
  documentEvents.dispatchEvent(new Event('visibilitychange'));
  assert.equal(FakeSocket.instances.length,2);
 }finally{session.close();}
});

test('a healthy lobby retries missing ready acknowledgement and stops as soon as it appears',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});
 try{
  const connected=session.connect(),wire=FakeSocket.instances[0];
  const waiting={...room,started:false,seats:room.seats.map(p=>({...p,ready:false}))};
  wire.message({type:'welcome',protocol:2,room:waiting});await connected;
  session.setReady(true);
  const sent=()=>wire.messages.filter(packet=>packet.type==='ready'&&packet.ready).length;
  t.mock.timers.tick(2001);
  assert.equal(sent(),2);
  wire.message({type:'state',state:null,room:{...waiting,seats:waiting.seats.map(p=>({...p,ready:p.team===seat.team}))}});
  t.mock.timers.tick(5000);
  assert.equal(sent(),2);
 }finally{session.close();}
});

test('first connection stays open for an additional handshake when the first try stalls',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});
 try{
  const ready=session.connect();
  t.mock.timers.tick(8010);
  assert.equal(session.transportStage,'retry');
  t.mock.timers.tick(6990);
  assert.equal(FakeSocket.instances.length,2);
  FakeSocket.instances[1].message({type:'welcome',protocol:2,room});
  assert.equal(await ready,session);
  assert.equal(session.transportStage,'connected');
 }finally{session.close();}
});

test('an upgraded socket has a separate room-state waiting stage and deadline',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});
 try{
  const ready=session.connect();
  t.mock.timers.tick(7500);
  const socket=FakeSocket.instances[0];
  socket.onopen();
  assert.equal(session.transportStage,'welcome');
  t.mock.timers.tick(4000);
  assert.equal(FakeSocket.instances.length,1);
  socket.message({type:'welcome',protocol:2,room});
  await ready;
  assert.equal(session.transportStage,'connected');
 }finally{session.close();}
});

test('a transport that throws while opening is retried within the first room deadline',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 let opens=0;
 class FlakySocket extends FakeSocket{
  constructor(...args){
   if(!opens++)throw Error('socket could not be opened');
   super(...args);
  }
 }
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FlakySocket});
 try{
  const ready=session.connect();
  assert.equal(session.transportStage,'retry');
  t.mock.timers.tick(501);
  FakeSocket.instances[0].message({type:'welcome',protocol:2,room});
  assert.equal(await ready,session);
 }finally{session.close();}
});

test('the return of mobile connectivity wakes one pending retry and leaves a live socket alone',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const networkEvents=new EventTarget();
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket,networkEvents});
 try{
  const joined=session.connect(),old=FakeSocket.instances[0];
  old.message({type:'welcome',protocol:2,room});
  await joined;
  assert.deepEqual(old.messages.map(packet=>packet.type),['ping']);
  session.setReady(true);
  old.close(1006);
  networkEvents.dispatchEvent(new Event('online'));
  assert.equal(FakeSocket.instances.length,2);
  networkEvents.dispatchEvent(new Event('online'));
  t.mock.timers.tick(900);
  assert.equal(FakeSocket.instances.length,2);
  const next=FakeSocket.instances[1];
  next.message({type:'welcome',protocol:2,room});
  assert.ok(next.messages.some(packet=>packet.type==='ready'&&packet.ready));
  assert.equal(session.connection,'connected');
  session.close();
  networkEvents.dispatchEvent(new Event('online'));
  assert.equal(FakeSocket.instances.length,2);
 }finally{session.close();}
});

test('saved assistance and shot preferences reach the room before model readiness can start kickoff',()=>{const sent=[],session={...seat,room:{...room,started:false},connection:'connected',subscribe(){return()=>{};},send(p){sent.push(p);return true;},setReady(ready){sent.push({type:'ready',ready});},leave(){}};const client=createOnlineSimulation(session,{controlMode:'assisted',shotKind:'lob'});client.ready();assert.deepEqual(sent,[{type:'mode',mode:'assisted'},{type:'shot-kind',kind:'lob'},{type:'ready',ready:true}]);assert.equal(client.state.paused,true);client.dispose();});

test('online sessions retain roster details and recover a lost delta base on the next full frame',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});
 const wire=(sim,seq,details)=>JSON.parse(JSON.stringify(packOnlineState(sim.state,seq,undefined,details)));
 const sim=createFootballSimulation({humanTeams:['home','away'],opponent:'madrid'});
 try{
  const promise=session.connect(),socket=FakeSocket.instances[0];
  assert.ok(socket.protocols.includes(ONLINE_DELTA_CAPABILITY));
  socket.message({type:'welcome',protocol:2,room});await promise;
  const first=wire(sim,41,true);
  socket.message({type:'state',state:first});
  sim.update(.05);const next=wire(sim,42,false);
  socket.message({type:'state',delta:encodeOnlineDelta(first,next)});
  assert.equal(session.packet.seq,42);
  assert.deepEqual(session.packet.teamSheets,first.teamSheets);
  assert.deepEqual(session.packet.players,next.players);
  sim.update(.05);const missing=wire(sim,43,false);
  sim.update(.05);const later=wire(sim,44,false);
  socket.message({type:'state',delta:encodeOnlineDelta(missing,later)});
  assert.equal(session.packet.seq,42);
  socket.message({type:'state',state:later});
  assert.equal(session.packet.seq,44);
  socket.close(1006);t.mock.timers.tick(501);
  const replacement=FakeSocket.instances[1];
  replacement.message({type:'welcome',protocol:2,room});
  sim.update(.05);const future=wire(sim,45,false);
  replacement.message({type:'state',delta:encodeOnlineDelta(later,future)});
  assert.equal(session.packet.seq,44,'a replacement socket has no delta base yet');
  replacement.message({type:'state',state:future});
  assert.equal(session.packet.seq,45);
 }finally{session.close();}
});

test('negotiated flow sends a receipt for the newest successfully decoded snapshot in each burst',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});
 const simulation=createFootballSimulation({humanTeams:['home','away'],opponent:'madrid'});
 const snapshot=seq=>JSON.parse(JSON.stringify(packOnlineState(simulation.state,seq)));
 const first=snapshot(11);
 simulation.update(.05);const second=snapshot(12);
 simulation.update(.05);const missing=snapshot(13);
 simulation.update(.05);const later=snapshot(14);
 try{
  const connected=session.connect(),socket=FakeSocket.instances[0];
  const receipts=()=>socket.messages.filter(packet=>packet.type==='snapshot-receipt').map(packet=>packet.seq);
  assert.ok(socket.protocols.includes(ONLINE_FLOW_CAPABILITY));
  assert.ok(socket.protocols.includes(ONLINE_DELTA_CAPABILITY));
  socket.message({type:'welcome',protocol:2,room,stateFlow:true});
  await connected;
  socket.message({type:'state',state:null});
  assert.deepEqual(receipts(),[]);
  socket.message({type:'state',state:first});
  t.mock.timers.tick(40);
  socket.message({type:'state',delta:encodeOnlineDelta(first,second)});
  t.mock.timers.tick(40);
  socket.message({type:'state',delta:encodeOnlineDelta(missing,later)});
  assert.equal(session.packet.seq,12);
  t.mock.timers.tick(19);
  assert.deepEqual(receipts(),[]);
  t.mock.timers.tick(1);
  assert.deepEqual(receipts(),[12]);

  socket.message({type:'state',delta:encodeOnlineDelta(missing,later)});
  t.mock.timers.tick(100);
  assert.deepEqual(receipts(),[12],'an invalid delta cannot start a new receipt burst');
  socket.message({type:'state',state:later});
  t.mock.timers.tick(100);
  assert.deepEqual(receipts(),[12,14],'a full frame can restart receipts after a missing delta base');
 }finally{session.close();}
});

test('pending flow receipts never leak into a reconnect and wait for its new baseline',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});
 const simulation=createFootballSimulation({humanTeams:['home','away'],opponent:'madrid'});
 const receipts=socket=>socket.messages.filter(packet=>packet.type==='snapshot-receipt').map(packet=>packet.seq);
 try{
  const connected=session.connect(),old=FakeSocket.instances[0];
  old.message({type:'welcome',protocol:2,room,stateFlow:true});
  await connected;
  old.message({type:'state',state:packOnlineState(simulation.state,41)});
  t.mock.timers.tick(80);
  old.close(1006);
  t.mock.timers.tick(501);
  const replacement=FakeSocket.instances[1];
  replacement.message({type:'welcome',protocol:2,room,stateFlow:true});
  old.message({type:'state',state:packOnlineState(simulation.state,42)});
  t.mock.timers.tick(100);
  assert.deepEqual(receipts(old),[]);
  assert.deepEqual(receipts(replacement),[]);
  replacement.message({type:'state',state:packOnlineState(simulation.state,1)});
  t.mock.timers.tick(100);
  assert.deepEqual(receipts(replacement),[1]);
  replacement.message({type:'state',state:packOnlineState(simulation.state,2)});
  session.close();
  t.mock.timers.tick(100);
  assert.deepEqual(receipts(replacement),[1]);
 }finally{session.close();}
});

test('older servers receive no snapshot receipts without agreeing to flow control',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 FakeSocket.instances=[];
 const session=createOnlineSession(seat,{origin:'https://arena.example',WebSocketClass:FakeSocket});
 const simulation=createFootballSimulation({humanTeams:['home','away'],opponent:'madrid'});
 try{
  const connected=session.connect(),socket=FakeSocket.instances[0];
  assert.ok(socket.protocols.includes(ONLINE_FLOW_CAPABILITY));
  socket.message({type:'welcome',protocol:2,room});
  await connected;
  const first=packOnlineState(simulation.state,41);
  socket.message({type:'state',state:first});
  simulation.update(.05);const second=packOnlineState(simulation.state,42);
  socket.message({type:'state',delta:encodeOnlineDelta(first,second)});
  t.mock.timers.tick(200);
  assert.equal(session.packet.seq,42);
  assert.ok(socket.messages.every(packet=>packet.type!=='snapshot-receipt'));
 }finally{session.close();}
});
