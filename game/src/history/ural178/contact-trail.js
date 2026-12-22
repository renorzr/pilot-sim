// Only append immutable samples. Replay chunks and retry checkpoints can
// share the prefix even while the solver is accumulating the next interval.
export function appendContact(u,point){
 u.track.push({...point,seed:u.seed+u.track.length*137,break:!!u.detached});
 u.detached=false;
}

export function recordContact(s,loaded,time,h,speed){
 const f=s.offField,u=s.ural178,parts=new Map();
 for(const row of loaded){
  const family=row.id.split('-')[0];
  const key=row.group?'wheel:'+row.group.g.id:
   family==='engine'?(row.localX<0?'left':'right'):
   family==='belly'?'body':row.id;
  if(!parts.has(key)||parts.get(key).impulse<row.impulse)parts.set(key,row);
 }
 const hits=Array.from(parts,([key,{point:{x,z}}])=>({key,x,z}));
 const previous=f.contacts;
 f.contacts=hits;
 if(!u)return;
 const changed=previous?.length!==hits.length||hits.some(hit=>!previous.some(p=>p.key===hit.key));
 if(changed&&u.pendingContact){
  appendContact(u,u.pendingContact);
  u.pendingContact=null;
 }
 if(!hits.length){u.detached=true;return;}
 const point={x:s.x,z:s.z,time:time+h*loaded[0].fraction,yaw:s.yaw,speed,hits};
 const last=u.track.at(-1);
 if(changed||!last||Math.hypot(last.x-s.x,last.z-s.z)>=1.2){
  appendContact(u,point);
  u.pendingContact=null;
 }else u.pendingContact=point;
}
