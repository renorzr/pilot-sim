import {airportOf} from '../../airports/registry.js';

const labels={roof:'九龙楼顶',hill:'棋盘山',threshold:'跑道入口',tower:'塔台',sea:'海面'};

// Anchor windows to crossings on this take. An abbreviated practice flight
// cannot supply a missing leg, and a go-around never fabricates a landing.
export function kaiTakClips(recording){
 const clips=[];
 for(const seg of recording.replaySegments()){
  const {id:segment,airportId,start,end}=seg;
  const marks=seg.igs.marks;
  function add(station,time,before,after,type){
   if(time==null||time>end)return;
   const from=Math.max(start,time-before),to=Math.min(end,time+after);
   if(to<=from)return;
   const template=station?'kai-'+station:'air-follow';
   clips.push({id:clips.length,segment,airportId,start:from,end:to,time,
    label:labels[station]??(type==='goaround'?'复飞爬升':'任务收尾'),
    type,eventOffset:time-from,recordedDuration:to-from,duration:Math.max(3,to-from+(to===end?1:0)),
    camera:{kind:station?'ground':'air',template}});
  }
  add('roof',marks.roof,4,4,'final');
  add('hill',marks.hill,4,5,'turn');
  add('threshold',marks.threshold,4,5,'final');
  add('tower',marks.touchdown,2,11,'touchdown');
  add(null,marks.toga,3,7,'goaround');
  const last=recording.sample(segment,end);
  if(last.result){
   const station=last.z< -2300?'sea':last.result.success?'tower':null;
   add(station,end,8,0,last.result.success?'complete':'failure');
  }else if(!clips.some(c=>c.segment===segment))add(null,end,8,0,'start');
 }
 return clips;
}

export function kaiTakPose(s,shot,{aspect}){
 const {scenery:a,runway,elevationM}=airportOf(s);
 const station=shot.template.slice(4);
 let position;
 if(station==='roof'){
  const roof=a.solids.find(b=>b.id==='block-1693');
  position=[roof.cx,roof.topY+6,roof.cz];
 }else if(station==='hill')position=[a.center.x,a.heightAt(a.center.x,a.center.z)+5,a.center.z];
 else if(station==='threshold')position=[-109,10,35];
 else if(station==='tower')position=[-170,46,622];
 else position=[119,8-elevationM,-runway.length-112];
 const target=[s.x,s.y+1,s.z];
 const range=Math.hypot(...target.map((v,i)=>v-position[i]));
 const fov=2*Math.atan(56/(range*Math.min(1.24,aspect)))*180/Math.PI;
 return {position,target,subject:target,part:'aircraft',fixedPosition:true,tracking:true,fov,
  cameraClearance:station==='sea'?1:2};
}
