import {createRoot} from 'react-dom/client';
import {createElement} from 'react';
import {Instruments} from '../../Instruments.jsx';
import {createWorld} from '../../world.js';
import {FlightCameraRig} from '../../views/camera-rig.js';
import {createViewState} from '../../views/view-state.js';
import {getLanguage} from '../../i18n/index.js';
import {siteUrl} from '../../urls.js';
import {prepareRecording} from '../../replay/recorded-airports.js';
import {prepareKaiTakScene} from './index.js';
import {approachTour} from './tour.js';
import './viewer.css';

const cameras={
 harbour:[[2350,910,2300],[200,30,-980],47],
 lights:[[845,213,2760],[130,21,1680],34],
 stands:[[-347,60,375],[-414,0,600],39],
 hill:[[274,134,2425],[-199,72,1912],16],
 roofs:[[550,78,2070],[690,31,1860],39],
 apron:[[-110,7,232],[-432,15,656],40],
 tower:[[-110,4,445],[-214,23,650],27],
 taxi:[[-110,5,40],[-110,3,-800],37],
 threshold:[[0,6,155],[0,3,-420],39],
 seawall:[[102,33,-2920],[-54,2,-2710],46],
 channel:[[-588,412,-3560],[-35,0,-902],44],
 island:[[320,171,-1050],[4780,110,-1610],31]
};
class TourCamera extends FlightCameraRig{
 update(s,view,dt,options){
  const point=cameras[view.station];
  if(!point)return super.update(s,view,dt,options);
  const [position,target,fov]=point;
  this.camera.clearViewOffset();this.camera.fov=fov;this.camera.position.set(...position);
  this.camera.up.set(0,1,0);this.camera.lookAt(...target);this.camera.updateProjectionMatrix();
  this.initialized=false;this.mode=view.station;this.target.set(...target);
  return true;
 }
}
const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
export async function showKaiTak(root){
 const en=getLanguage()==='en',label=(cn,english)=>en?english:cn;
 root.className='kai-tak';
 root.innerHTML=`<div class="kt-view"></div><img class="kt-trim" alt="" hidden>
  <div class="kt-instruments"></div><div class="kt-title"><strong>${label('香港启德','KAI TAK')} · 1993</strong>　IGS 13 <small></small></div>
  <nav hidden><button type="button"></button><select aria-label="${label('视角','View')}"></select>
  <input type="range" aria-label="${label('进近回放','Approach replay')}" min="0" step="0.1" value="0">
  <output></output><a href="${siteUrl('')}">${label('返回','Back')}</a></nav>`;
 const find=q=>root.querySelector(q);
 const status=find('small'),host=find('.kt-view'),trim=find('img'),nav=find('nav');
 const play=find('button'),seek=find('input'),choose=find('select'),readout=find('output');
 for(const [id,cn,english] of [
  ['exterior','机外','Exterior'],['cockpit','机内','Cockpit'],['harbour','九龙湾','Kowloon Bay'],
  ['hill','格仔山','Checkerboard Hill'],['roofs','九龙城','Kowloon City'],['apron','客运大楼','Passenger terminal'],
  ['lights','弧形引导灯','Lead-in lights'],['stands','机位','Stands'],
  ['tower','塔台','Tower'],['taxi','滑行道','Taxiway'],['threshold','13 入口','Threshold 13'],
  ['seawall','海堤','Seawall'],['channel','跑道全景','Runway'],['island','维多利亚港','Victoria Harbour']
 ])choose.add(new Option(label(cn,english),id));
 status.textContent=label('载入历史地景','Loading scenery');
 const frame=await prepareKaiTakScene();
 trim.src=siteUrl('assets/cockpit-frame.png');
 const {recording,end}=await approachTour(frame,async seconds=>{
  status.textContent=label('生成进近回放','Recording approach')+' · '+seconds+' s';
  await tick();
 });
 await prepareRecording(recording);
 seek.max=end.time;
 const view=createViewState('exterior');
 view.distance=121;view.elevation=.17;view.azimuth=-.12;
 let world,time=0,playing=false,then=0,animation;
 try{
  await new Promise((resolve,reject)=>{
   world=createWorld(host,resolve,message=>reject(Error(message)),frame.airportId,
    v=>status.textContent=label('载入模型','Loading models')+' · '+v.percent+'%',{CameraRig:TourCamera,aircraft:end.aircraft});
  });
  await trim.decode();
 }catch(error){world?.dispose();throw error;}
 const panel=createRoot(find('.kt-instruments'));
 status.textContent='';nav.hidden=false;
 function draw(){
  const s=recording.sample(0,time);
  world.update(s,undefined,{view});
  if(!trim.hidden)panel.render(createElement(Instruments,{state:s}));
  seek.value=time;
  readout.textContent=time.toFixed(1)+' s';
  root.dataset.frame=String(world.frameStats().renderCount);
  root.dataset.station=choose.value;
 }
 function playback(on){
  playing=on;then=performance.now();cancelAnimationFrame(animation);
  play.textContent=playing?label('暂停','Pause'):label('播放','Play');
  if(on)animation=requestAnimationFrame(advance);
 }
 function advance(now){
  time=Math.min(end.time,time+Math.min(.25,(now-then)/1000));then=now;
  draw();
  if(time<end.time)animation=requestAnimationFrame(advance);
  else playback(false);
 }
 play.onclick=()=>{if(time>=end.time)time=0;playback(!playing);};
 seek.oninput=()=>{playback(false);time=Number(seek.value);draw();};
 choose.onchange=async()=>{
  view.station=choose.value;
  const fixed=!!cameras[view.station],cockpit=view.station==='cockpit';
  view.mode=fixed||cockpit?'cockpit':'exterior';view.resetSerial++;
  if(!cockpit)panel.render(null);
  trim.hidden=!cockpit;host.classList.toggle('kt-window',cockpit);
  if(fixed)playback(false);
  await tick();await tick();draw();
 };
 addEventListener('resize',async()=>{await tick();await tick();draw();});
 addEventListener('pagehide',event=>{playback(false);if(!event.persisted){panel.unmount();world.dispose();}});
 draw();playback(false);
}
