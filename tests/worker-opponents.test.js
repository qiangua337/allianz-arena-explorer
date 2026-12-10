import assert from 'node:assert/strict';
import test from 'node:test';
import worker,{FootballRoom} from '../multiplayer/worker.js';
import {footballTeams,opponentSquad} from '../dist/football-teams.js';
import {defaultSelection} from '../dist/football-squads.js';
import {ONLINE_PROTOCOL} from '../dist/online-protocol.js';

const origin='https://arena.example';
const roomAPI='/api/online/rooms';
const addedClubs=['liverpool','arsenal','united','psg','inter','atletico'];

function fixture(){
 const data=new Map(),sockets=[];
 let writes=0;
 const context={
  storage:{
   get:async keys=>new Map(keys.filter(key=>data.has(key)).map(key=>[key,structuredClone(data.get(key))])),
   put:async entries=>{writes++;for(const [key,value] of Object.entries(entries))data.set(key,structuredClone(value));},
   setAlarm:async()=>{},
  },
  getWebSockets:()=>sockets,
  blockConcurrencyWhile(initialise){this.ready=initialise();},
 };
 let room;
 const env={ROOMS:{idFromName:code=>code,get:()=>({fetch:request=>room.fetch(request)})}};
 return{
  get writes(){return writes;},
  async restore(){room=new FootballRoom(context);await context.ready;return room;},
  attach(team){
   const socket={deserializeAttachment:()=>({team}),packets:[],send(value){this.packets.push(JSON.parse(value));}};
   sockets.push(socket);
   return socket;
  },
  fetch(path,{method='POST',data,headers}={}){
   const body=data===undefined?undefined:JSON.stringify(data);
   return worker.fetch(new Request(origin+path,{method,body,headers}),env);
  },
 };
}

test('a guest can recover a lost join response after the room restarts without a second storage write',async()=>{
 const service=fixture();
 await service.restore();
 const host=await (await service.fetch(roomAPI,{data:{protocol:ONLINE_PROTOCOL,teamChoice:true}})).json();
 const path=roomAPI+'/'+host.code+'/join';
 const claim='a'.repeat(32),join={protocol:ONLINE_PROTOCOL,claim};
 const assigned=await service.fetch(path,{data:join});
 assert.equal(assigned.status,200);
 const guest=await assigned.json();
 assert.equal(guest.team,'away');
 assert.equal(Object.hasOwn(guest,'awayClaim'),false);
 await service.restore();
 const writes=service.writes;
 for(const fields of [{claim},{token:guest.token},{token:host.token}]){
  const response=await service.fetch(path,{data:{protocol:ONLINE_PROTOCOL,...fields}});
  assert.equal(response.status,200);
  assert.equal((await response.json()).token,fields.token||guest.token);
 }
 for(const fields of [{},{claim:'b'.repeat(32)},{claim:'a'}]){
  assert.equal((await service.fetch(path,{data:{protocol:ONLINE_PROTOCOL,...fields}})).status,409);
 }
 assert.equal(service.writes,writes);
});

test('concurrent create retries and a resumed room return the same private host seat and expiry',async()=>{
 const service=fixture();
 await service.restore();
 const data={protocol:ONLINE_PROTOCOL,teamChoice:true,claim:'4'.repeat(32)};
 const responses=await Promise.all([service.fetch(roomAPI,{data}),service.fetch(roomAPI,{data})]);
 assert.deepEqual(responses.map(response=>response.status).sort(),[200,201]);
 const created=responses.find(response=>response.status===201);
 assert.match(created.headers.get('Server-Timing'),/arena_store;dur=\d+, arena_room;dur=\d+/);
 const original=await created.json();
 const retried=await responses.find(response=>response.status===200).json();
 assert.deepEqual(retried,original);
 assert.equal(original.team,'home');
 assert.equal(Object.hasOwn(original,'hostClaim'),false);
 await service.restore();
 const restored=await service.fetch(roomAPI,{data});
 assert.equal(restored.status,200);
 assert.deepEqual(await restored.json(),original);
 assert.equal(service.writes,1);
 const joined=await service.fetch(roomAPI+'/'+original.code+'/join',{data:{protocol:ONLINE_PROTOCOL,claim:data.claim}});
 assert.equal((await joined.json()).team,'away');
});

test('room creation supports every club in the shared opponent registry',async()=>{
 assert.ok(addedClubs.every(id=>footballTeams.some(club=>club.id===id)));
 for(const {id} of footballTeams){
  const service=fixture(),room=await service.restore();
  const response=await service.fetch(roomAPI,{data:{protocol:ONLINE_PROTOCOL,opponent:id}});
  assert.equal(response.status,201,id);
  assert.equal((await response.json()).opponent,id);
  assert.deepEqual(room.publicRoom().lineups.away,defaultSelection('away',id),id);
 }
});

test('new opponent identity and squad survive joining, both players ready, kickoff and room reconstruction',async t=>{
 let now=1_000_000;
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'setInterval',callback=>({callback}));
 t.mock.method(globalThis,'clearInterval',()=>{});
 const service=fixture(),opponent='arsenal';
 await service.restore();
 const created=await service.fetch(roomAPI,{data:{protocol:ONLINE_PROTOCOL,opponent}});
 assert.equal(created.status,201);
 const host=await created.json();
 assert.equal(host.opponent,opponent);
 const joinPath=roomAPI+'/'+host.code+'/join';
 const joined=await service.fetch(joinPath,{data:{protocol:ONLINE_PROTOCOL}});
 assert.equal(joined.status,200);
 assert.equal((await joined.json()).opponent,opponent);

 // Attach sockets as accepted, hibernating Cloudflare connections.
 const home=service.attach('home'),away=service.attach('away');
 const room=await service.restore();
 const send=(socket,packet)=>room.webSocketMessage(socket,JSON.stringify(packet));
 const squad=opponentSquad(opponent);
 const selection=defaultSelection('away',opponent);
 const substitute=squad.bench.find(player=>!player.keeper);
 selection.xi[1]=substitute.player.number;
 await send(away,{type:'lineup',selection});
 assert.deepEqual(room.publicRoom().lineups.away,selection);
 await send(home,{type:'ready',ready:true});
 assert.equal(room.publicRoom().started,false);
 await send(away,{type:'ready',ready:true});
 for(let tick=0;tick<70&&room.sim.state.phase!=='playing';tick++){
  now+=50;
  room.timer.callback();
 }
 assert.equal(room.sim.state.phase,'playing');
 assert.equal(room.sim.state.fixture.id,opponent);
 assert.equal(room.sim.state.players.find(player=>player.id==='away-1').name,substitute.player.name);
 for(const socket of [home,away]){
  const state=socket.packets.at(-1).state;
  assert.equal(state.v,ONLINE_PROTOCOL);
  assert.equal(state.players.length,22);
  assert.deepEqual(state.players.slice(11).map(player=>player[10]),selection.xi);
 }

 await room.persist();
 const recovered=await service.restore();
 recovered.broadcast(true);
 assert.equal(recovered.publicRoom().opponent,opponent);
 assert.equal(recovered.sim.state.phase,'playing');
 assert.equal(recovered.sim.state.players.find(player=>player.id==='away-1').name,substitute.player.name);
 assert.deepEqual(away.packets.at(-1).state.players.slice(11).map(player=>player[10]),selection.xi);
});

test('opponent lookup preserves the default team and existing origin and seat checks',async()=>{
 const service=fixture();
 await service.restore();
 const rejected=await service.fetch(roomAPI,{data:{protocol:ONLINE_PROTOCOL,opponent:'arsenal'},
  headers:{Origin:'https://different.example'}});
 assert.equal(rejected.status,403);
 const created=await service.fetch(roomAPI,{data:{protocol:ONLINE_PROTOCOL,opponent:'constructor'}});
 assert.equal(created.status,201);
 const host=await created.json();
 assert.equal(host.opponent,'dortmund');
 const denied=await service.fetch(roomAPI+'/'+host.code+'/socket',{method:'GET',
  headers:{Upgrade:'websocket','Sec-WebSocket-Protocol':'arena-v2, seat.invalid'}});
 assert.equal(denied.status,403);
});

test('each seat chooses and confirms its own club before two prepared clients can kick off',async t=>{
 let now=1_000_000;
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'setInterval',callback=>({callback}));
 t.mock.method(globalThis,'clearInterval',()=>{});
 const service=fixture();
 await service.restore();
 const created=await service.fetch(roomAPI,{data:{protocol:ONLINE_PROTOCOL,teamChoice:true,opponent:'madrid'}});
 assert.equal(created.status,201);
 const seat=await created.json();
 assert.equal(seat.teamChoice,true);
 assert.deepEqual(seat.clubs,{home:null,away:null});
 const joined=await service.fetch(roomAPI+'/'+seat.code+'/join',{data:{protocol:ONLINE_PROTOCOL}});
 assert.equal(joined.status,200);
 assert.deepEqual((await joined.json()).clubs,{home:null,away:null});
 const home=service.attach('home'),away=service.attach('away');
 let room=await service.restore(),requestId=0;
 const send=async(socket,packet)=>{
  const id=++requestId;
  await room.webSocketMessage(socket,JSON.stringify({...packet,id}));
  return socket.packets.find(p=>p.type==='result'&&p.id===id);
 };

 assert.equal((await send(home,{type:'ready',ready:true})).ok,false);
 assert.equal((await send(away,{type:'club',club:'constructor'})).ok,false);
 assert.equal((await send(home,{type:'club',club:'arsenal',team:'away'})).ok,true);
 assert.deepEqual(room.publicRoom().clubs,{home:'arsenal',away:null});
 assert.deepEqual(room.publicRoom().lineups.home,defaultSelection('home','dortmund','arsenal'));
 assert.equal((await send(home,{type:'confirm',confirmed:true})).ok,false);
 assert.equal((await send(away,{type:'club',club:'arsenal',team:'home'})).ok,true,'both seats may choose the same club');
 assert.deepEqual(room.publicRoom().clubs,{home:'arsenal',away:'arsenal'});

 const homeSelection=defaultSelection('home','arsenal','arsenal');
 const substitute=opponentSquad('arsenal').bench.find(player=>!player.keeper);
 homeSelection.xi[1]=substitute.player.number;
 assert.equal((await send(home,{type:'lineup',selection:homeSelection})).ok,true);
 const previous=structuredClone(room.publicRoom().clubs);
 assert.equal((await send(home,{type:'confirm',confirmed:true,clubs:previous})).ok,true);
 assert.equal((await send(away,{type:'club',club:'inter',team:'home'})).ok,true);
 assert.deepEqual(room.publicRoom().confirmed,{home:false,away:false},'a new matchup needs both confirmations again');
 assert.deepEqual(room.publicRoom().lineups.home,homeSelection,'the other club choice cannot replace my XI');
 assert.equal((await send(home,{type:'confirm',confirmed:true,clubs:previous})).ok,false,'a stale display cannot confirm a changed matchup');
 assert.equal((await send(away,{type:'rules',rules:{mode:'league'}})).ok,false);

 const clubs=structuredClone(room.publicRoom().clubs);
 assert.equal((await send(home,{type:'confirm',confirmed:true,clubs})).ok,true);
 assert.equal((await send(home,{type:'rules',rules:{mode:'league',duration:180}})).ok,true);
 assert.deepEqual(room.publicRoom().confirmed,{home:false,away:false},'rule changes require confirmation again');
 for(const socket of [home,away])assert.equal((await send(socket,{type:'confirm',confirmed:true,clubs})).ok,true);
 assert.equal(room.publicRoom().started,false,'confirmation does not start the clock while browsers prepare');
 assert.equal((await send(away,{type:'club',club:'liverpool'})).ok,false);
 assert.equal((await send(home,{type:'rules',rules:{mode:'league'}})).ok,false);
 assert.equal((await send(home,{type:'lineup',selection:homeSelection})).ok,false);
 assert.equal((await send(away,{type:'confirm',confirmed:false})).ok,false);
 room=await service.restore();
 assert.deepEqual(room.publicRoom().clubs,clubs);
 assert.deepEqual(room.publicRoom().confirmed,{home:true,away:true});
 assert.equal(room.publicRoom().started,false);
 assert.equal((await send(home,{type:'ready',ready:true})).ok,true);
 assert.equal(room.publicRoom().started,false);
 assert.equal((await send(away,{type:'ready',ready:true})).ok,true);
 assert.equal(room.publicRoom().started,true);
 assert.equal(room.sim.state.homeFixture.id,'arsenal');
 assert.equal(room.sim.state.fixture.id,'inter');
 assert.equal(room.sim.state.players.find(p=>p.id==='home-1').name,substitute.player.name);
 assert.deepEqual(away.packets.findLast(p=>p.state).state.players.slice(11).map(player=>player[10]),defaultSelection('away','inter','arsenal').xi);

 room=await service.restore();
 assert.equal(room.sim.state.homeFixture.id,'arsenal');
 assert.equal(room.sim.state.fixture.id,'inter');
 room.sim.state.phase='fulltime';
 room.refresh();
 await send(home,{type:'rematch'});
 await send(away,{type:'rematch'});
 assert.deepEqual(room.publicRoom().clubs,clubs);
 assert.equal(room.sim.state.phase,'kickoff');
 assert.deepEqual(room.sim.state.teamSheets.home.xi,homeSelection.xi);
});
