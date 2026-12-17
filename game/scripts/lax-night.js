// Local QA entry only. The same force-integrated flight and world as the app.
// Save a frame after an integral number of pilot steps regardless of GPU speed.
import {createWorld} from '../src/world.js';
import {createFlight,advanceFlight} from '../src/flight.js';
import {selectedAircraftPilot} from '../tests/helpers/selected-aircraft-pilot.mjs';
import {createViewState,orbitView} from '../src/views/view-state.js';

let world,flight,view;
const ready=new Promise((resolve,reject)=>{
 world=createWorld(document.querySelector('main'),resolve,reject,'lax',p=>window.progress=p);
});
window.start=async(levelId,timeOfDay)=>{
 await ready;
 flight=createFlight(null,{levelId,timeOfDay});
 view=createViewState('exterior');
 if(flight.timeOfDay!==timeOfDay)throw Error('Unexpected lighting');
 return flight.runwayId;
};
window.draw=async(steps,orbit,record=false,settle=false)=>{
 for(let i=0;i<steps;i++){
  if(flight.result)throw Error(JSON.stringify(flight.result));
  advanceFlight(flight,selectedAircraftPilot(flight,{skip:false,taxiSkip:false}),.02);
 }
 orbitView(view,...orbit);
 const gl=document.querySelector('canvas').getContext('webgl2'),pixel=new Uint8Array(4);
 const before=performance.now();
 world.update(flight,undefined,{view,dt:.1});
 gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
 const ms=performance.now()-before;
 const image=record?gl.canvas.toDataURL('image/jpeg',.94):null;
 if(settle)await world.settled();
 const {time,x,y,z,yaw,airborne,phase}=flight;
 const {triangles,calls}=world.stats();
 return {time,x,y,z,yaw,phase,airborne,view,ms,triangles,calls,image};
};
