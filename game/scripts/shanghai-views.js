// Standalone WebGL fixture. Only the camera is fixed. Flight controls and
// mission acceptance are exercised separately in the normal application.
import {FlightCameraRig} from '../src/views/camera-rig.js';
import {createWorld} from '../src/world.js';
import {advanceFlight,createFlight} from '../src/flight.js';
import {airportOf} from '../src/airports/registry.js';
import {departureOf} from '../src/missions/ground.js';
import {createViewState} from '../src/views/view-state.js';

const params=new URLSearchParams(location.search);
const id=['hongqiao','xiaoshan','lax'].includes(params.get('airport'))?params.get('airport'):'pudong';
const airport=airportOf(id),{stand,hold}=departureOf(id);
const geo=(lon,lat,y)=>{const {x,z}=airport.project(lon,lat);return [x,y,z];};
// SHA 410 faces a separate building north of T2. Keep both in the review.
const terminalViews=id==='lax'?{
 downtown:[geo(-118.282,34.036,860),geo(-118.258,34.05,190),40],
 venues:[geo(-118.36,33.942,620),geo(-118.339,33.956,32),37],
 coast:[geo(-118.44,33.916,980),geo(-118.432,33.95,5),55],
 apron:[[478,108,-1950],[726,32,-2078],36],
 approach:[[325,42,-1700],[255,12,-1629],39],
 aerial:[[1680,800,-5650],[310,15,-3520],46],
}:id==='hongqiao'?{
 t1:[[-610,48,-1650],[-895,10,-1910],36],
 t2:[[180,86,-1180],[610,10,-1600],34],
 from410:[[stand.x,8,stand.z],[580,12,-1500],32],
 apron:[[-719,25,-1830],[-822,11,-1895],36],
 approach:[[-285,109,-1570],[-945,11,-1930],24],
 aerial:[[1040,1010,-572],[-968,0,-1940],27],
}:{
 apron:[[-1070,25,-2130],[-1146,10,-2250],32],
 approach:[[-554,107,-1945],[-1190,12,-2460],25],
 aerial:[[1730,1640,-364],[-1540,0,-1820],33],
};
const shots={
 ...terminalViews,
 // Look down the gap between the two podiums to avoid foreground towers.
 bases:[geo(121.49960,31.23640,134),geo(121.50134,31.23640,41),63],
 jinmao:[geo(121.50105,31.23635,40),geo(121.501406,31.23725,48),84],
 shanghai:[geo(121.50105,31.23648,46),geo(121.501271,31.23555,52),84],
 // Pudong traffic-v1 source ways 330863991/330863565, 1451391712,
 // 198863526 and the northern mouths at nodes 1655/1633 (source indices).
 straight:[[1841,15,-750],[1841,1,-932],37],
 curve:[[-1650,134,-5880],[-1430,12,-6000],47],
 deck:[[2450,33,-5850],[2240,7,-5725],32],
 portal:[[1899,60,-1440],[1841,0,-1260],43],
 stand:[[stand.x-58,37,stand.z+66],[stand.x,5,stand.z],42],
 final:[[0,121,2000],[0,0,-480],29],
 taxi:[[hold.x+28,12,hold.z+18],[hold.x-70,0,hold.z-8],47],
 skyline:[geo(121.477,31.249,670),geo(121.5,31.238,190),32],
 river:[geo(121.477,31.214,2250),geo(121.496,31.24,0),51],
};
// Distance in metres along a fixed ray, including its vertical component.
function track(name,metres){
 if(terminalViews[name]){
  const [eye,target,fov]=terminalViews[name];
  return [eye.map((v,i)=>v+(v-target[i])*metres/Math.hypot(...eye.map((x,j)=>x-target[j]))),target,fov];
 }
 const homes=name==='homes';
 const target=homes?geo(121.473872,31.280084,39):geo(121.50134,31.23640,173);
 const eye=homes?geo(121.470872,31.274084,229):geo(121.49134,31.23290,440);
 const delta=eye.map((x,i)=>x-target[i]);
 return [target.map((x,i)=>x+metres*delta[i]/Math.hypot(...delta)),target,36];
}
let shot;
class FixedCamera extends FlightCameraRig {
 update(...args){
  if(!shot){this.sceneryFocus=null;return super.update(...args);}
  this.camera.clearViewOffset();this.camera.up.set(0,1,0);
  const [position,target,fov]=shot,camera=this.camera;
  this.mode='fixed';
  this.target.set(...target);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.fov=fov;
  camera.updateProjectionMatrix();
  this.sceneryFocus=camera.position;
  return true;
 }
}
let world;
const view=createViewState('exterior'),frame=()=>new Promise(requestAnimationFrame);
const ready=new Promise((resolve,reject)=>{
 world=createWorld(document.querySelector('main'),resolve,reject,id,p=>window.reviewStatus=p,{CameraRig:FixedCamera});
});
window.measure=async(name,timeOfDay,count=6,metres=0,capture=false,step=0)=>{
 await ready;
 shot=metres?track(name,metres):shots[name];
 const state=createFlight(null,{levelId:id+'-takeoff',timeOfDay});
 const gl=document.querySelector('canvas').getContext('webgl2'),pixel=new Uint8Array(4);
 function draw(){
  world.update(state,undefined,{view});
  // Include the GPU work instead of timing only the JS submission.
  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
 }
 if(count){draw();await world.settled();await frame();if(!capture)draw();}
 window.trafficFrame=delta=>{
  state.time+=delta;
  draw();
  return gl.canvas.toDataURL('image/jpeg',.96);
 };
 const start=performance.now();
 for(let i=0;i<(count||1);i++){await frame();state.time+=step;draw();}
 const ms=(performance.now()-start)/(count||1);
 const {calls,triangles,city}=world.stats();
 if(capture)window.reviewFrame=gl.canvas.toDataURL("image/jpeg",.97);
 return {id,name,visibility:state.weather.visibility,sourceCacheHit:city.sourceCacheHit,restoredTiles:city.urbanStats.restoredTiles,timeOfDay:state.timeOfDay,count,ms,fps:1000/ms,metres,shot,calls,triangles,buildings:city.urbanStats.visibleBuildings};
};

// Continuous camera sweep in geographic coordinates, independent of flight UI checks.
window.districtFrame=async(t,capture)=>{
 await ready;
 const west=id==='hongqiao',u=(1-Math.cos(Math.PI*t*2))/2;
 const lon=(west?121.474:121.555)+(west?-1:1)*(.071*u-.036);
 const lat=(west?31.246:31.205)+.009*Math.sin(t*2*Math.PI);
 const eye=geo(lon,lat,1050-440*u);
 const target=geo(lon+(west?-.036:.036),lat+.011*Math.sin(t*2*Math.PI),40);
 shot=[eye,target,39];
 const state=createFlight(null,{levelId:id+'-takeoff',timeOfDay:'night'});
 state.time+=t*72;
 const draw=()=>world.update(state,undefined,{view});
 if(!t){draw();await world.settled();await frame();}
 await frame();
 draw();
 const {calls,triangles,city}=world.stats(),r=city.roadTraffic.regional;
 return {t,lon,lat,shot,time:state.time,visibility:state.weather.visibility,calls,triangles,
  detail:city.urbanStats.detailTiles,lights:r.lights,tiles:r.loadedTileIds,pending:r.pendingTiles,unavailable:r.unavailableTiles,
  now:performance.now(),image:capture?document.querySelector('canvas').toDataURL('image/jpeg',.97).split(',')[1]:null};
};

// Follow the Pudong trunk crossing z=0, with a fixed simulation time during
// the orbit. Both revisions use the same camera even outside the old range.
window.trafficRange=async(i,capture=true)=>{
 await ready;
 const time=(i-Math.max(0,Math.min(6,i-22)))/10;
 const target=[9138.476+.178*time,2.41,-36.311+16.84*time];
 const angle=Math.PI*Math.max(0,Math.min(1,(i-22)/6));
 const range=65+15735*Math.pow(Math.max(0,Math.abs(i-25)-3)/22,3);
 const slope=.42,eye=[target[0]+range*slope*Math.sin(angle),target[1]+range*Math.sqrt(1-slope*slope),target[2]+range*slope*Math.cos(angle)];
 shot=[eye,target,34];
 const state=createFlight(null,{levelId:id+'-takeoff',timeOfDay:i===52?'day':'night'});
 state.time+=time;
 if(i===51||i===52)shot=shots.straight;
 const gl=document.querySelector('canvas').getContext('webgl2'),pixel=new Uint8Array(4);
 const draw=()=>world.update(state,undefined,{view});
 if(!i||i>=51){
  draw();await world.settled();
  while(i!==52&&world.stats().city.roadTraffic.regional.lights.pending)await new Promise(r=>setTimeout(r,100));
  for(let j=0;j<10;j++){await frame();draw();}
 }
 await frame();
 const start=performance.now();
 draw();
 gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
 const ms=performance.now()-start;
 const {calls,triangles,city:{roadTraffic:r}}=world.stats();
 return {i,time,shot,range:i<=50?range:null,ms,calls,triangles,
  points:r.render.lightPoints+r.regional.render.lightPoints,core:r.render.visible,regional:r.regional.render.visible,lights:r.regional.lights,
  image:capture?gl.canvas.toDataURL('image/jpeg',.97).split(',')[1]:null};
};

// Render short reproducible segments through the normal camera rig and controls.
// Fixed architectural views supplement the forward-facing cockpit.
window.terminalRun=async(name,timeOfDay,count=1)=>{
 await ready;
 const {selectedAircraftPilot}=await import('../tests/helpers/selected-aircraft-pilot.mjs');
 const [stage,mode]=name.split('-'),landing=stage==='landing';
 const state=createFlight(null,{levelId:id+(landing?'-landing':'-takeoff'),timeOfDay,operationsSeed:410,randomEvents:false});
 const step=()=>advanceFlight(state,selectedAircraftPilot(state,{taxiSkip:false}),.02);
 const pending=()=>landing?state.z>1200:stage==='taxi'&&(state.ground.stage!=='taxi'||state.ground.distance<90);
 for(let i=0;pending()&&i<15000&&!state.result;i++)step();
 if(pending()||state.result||state.timeOfDay!==timeOfDay)throw Error('Review segment unavailable '+name);
 shot=terminalViews[name];
 const cameraView=createViewState(mode||'exterior');
 if(stage==='taxi'&&mode==='exterior')cameraView.azimuth=state.yaw-.34;
 cameraView.resetSerial=++view.resetSerial;
 const draw=()=>world.update(state,undefined,{view:cameraView,dt:.1});
 draw();await world.settled();await frame();
 const canvas=document.querySelector('canvas'),rows=[];
 for(let i=0;i<count;i++){
  if(i){
   for(let j=0;j<10;j++)step();
   cameraView.azimuth+=.04;
   if(shot)shot=[shot[0].map((x,j)=>j===0?x+2:x),shot[1],shot[2]];
  }
  await frame();
  const start=performance.now();
  cameraView.revision++;
  draw();
  const img=canvas.toDataURL('image/jpeg',.95);
  const {triangles,city}=world.stats();
  if(!world.aircraftReady()||triangles<10000||!city.urbanStats.visibleBuildings||state.result)throw Error('Incomplete scene '+name);
  rows.push({img,ms:Math.round(performance.now()-start),triangles,shot,timeOfDay,model:state.aircraft.model,
   aircraft:[state.x,state.y,state.z],...world.viewStats()});
 }
 return rows;
};
