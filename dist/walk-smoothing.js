import {core,coreFlights,upperTierThreshold,upperThresholdLanding} from './building-layout.js';

// Frame-rate-independent easing of movement input; collisions still resolve
// each small physical step. Clearing input always stops immediately.
export function smoothWalkInput(state,x,z,dt){const amount=1-Math.exp(-Math.min(dt,.25)*18),length=Math.hypot(x,z),scale=length>1?1/length:1;state.x+=(x*scale-state.x)*amount;state.z+=(z*scale-state.z)*amount;if(!length){state.x=state.z=0;}return state;}

// Interpolate the eye path between landings. The collision solver and the
// gold guide always keep the discrete, physically reachable tread height.
export function stairCameraFloor(x,z,feet){
 if(x<core.minX||x>core.maxX)return feet;
 const portal=upperTierThreshold;
 if(Math.abs(z-portal.z)<portal.width/2){
  const fraction=(portal.x-x)/(portal.depth*portal.steps);
  const floor=portal.top+(upperThresholdLanding.y-portal.top)*fraction;
  if(fraction>=0&&fraction<=1&&Math.abs(floor-feet)<.25)return floor;
 }
 if(z<core.start||z>10)return feet;
 for(const flight of coreFlights){
  if(feet<flight.base-.01||feet>flight.top+.01||Math.abs(x-flight.x)>flight.width/2)continue;
  const along=(z-flight.z)*flight.dir;
  if(along<0||along>flight.run)continue;
  const floor=flight.base+(flight.top-flight.base)*along/flight.run;
  if(Math.abs(floor-feet)<.2)return floor;
 }
 return feet;
}
