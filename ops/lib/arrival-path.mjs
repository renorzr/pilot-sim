// Angles in the selected runway frame. Negative Z is the landing direction.
const dist=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const heading=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const rad=Math.PI/180;
const offset=(p,yaw,d)=>({...p,x:p.x+Math.sin(yaw)*d,z:p.z-Math.cos(yaw)*d});

// Ignore survey noise and artificial strip cuts when measuring the space
// between turns. Bound chord error on the original centreline.
function simplify(ps){
 const out=[];
 function visit(i,j){
  let max=1.8,k=-1;
  const a=ps[i],b=ps[j],yaw=heading(a,b),length=dist(a,b);
  for(let n=i+1;n<j;n++){
   const p=ps[n],along=(p.x-a.x)*Math.sin(yaw)-(p.z-a.z)*Math.cos(yaw);
   const d=dist(p,offset(a,yaw,Math.max(0,Math.min(length,along))));
   if(d>max){max=d;k=n;}
  }
  if(k<0)out.push(a);else{visit(i,k);visit(k,j);}
 }
 visit(0,ps.length-1);
 return [...out,ps.at(-1)];
}

// Fit circular turns between tangents. The ground model has a 12 m
// steering base and .65 rad lock (15.8 m radius). Leave steering reserve.
function rounded(raw){
 const ps=simplify(raw),corners=[];
 let yaw=0,burden=0,last=0,straight=Infinity;
 for(let i=0;i<ps.length-1;i++){
  const next=heading(ps[i],ps[i+1]),delta=turn(yaw,next),angle=Math.abs(delta);
  if(angle>122*rad||(!i&&angle>94*rad))return 'reverse';
  const tangent=Math.tan(angle/2),cut=tangent*18;
  if(i&&dist(ps[i-1],ps[i])+5<corners.at(-1).cut+cut)return 'tight';
  if(angle>35*rad){
   if(last*delta<0&&straight<cut+14)return 'switch';
   last=delta;straight=-cut;
  }
  straight+=dist(ps[i],ps[i+1]);
  burden+=angle*angle;
  corners.push({yaw,delta,angle,cut,tangent});
  yaw=next;
 }
 const points=[];
 for(const [i,c] of corners.entries()){
  const p=ps[i],{yaw,delta,angle,tangent}=c;
  if(angle<2*rad){points.push(p);continue;}
  const before=i?dist(ps[i-1],p)-corners[i-1].cut:Infinity;
  const after=dist(p,ps[i+1])-(corners[i+1]?.cut||0);
  const cut=Math.min(21*tangent,before,after);
  if(cut<15.8*tangent&&angle>30*rad)return 'radius';
  if(cut<1){points.push(p);continue;}
  c.cut=cut;
  const start=offset(p,yaw,-cut),r=Math.sign(delta)*cut/tangent;
  const center=offset(start,yaw+Math.PI/2,r);
  const steps=Math.ceil(angle/(12*rad));
  for(let k=0;k<=steps;k++){
   const q=offset(center,yaw+Math.PI/2+delta*k/steps,-r);
   if(!points.length||dist(points.at(-1),q)>.25)points.push(q);
  }
 }
 points.push(ps.at(-1));
 return {points,burden};
}

const side=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
function crossesItself(ps){
 for(let i=3;i<ps.length;i++){
  const a=ps[i-1],b=ps[i];
  for(let j=1;j<i-1;j++){
   const c=ps[j-1],d=ps[j];
   if(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)return true;
  }
 }
 return false;
}

// Check the directed chain before fitting arcs. On long straight stretches
// several feature IDs may be represented by one simplified guidance chord.
function sourceCheck(airport,nodes){
 const features=new Map(airport.data.osm.features.map(f=>[f.id,f])),lines=new Map();
 return state=>{
  for(let q=state;q.next;q=q.next){
   const a=nodes[q.i],b=nodes[q.next.i],id=q.edge.source.sourceId;
   if(id==='source-endpoint-snap'&&dist(a,b)<1.6)continue;
   if(q.edge.source.name==='APRON'&&dist(a,b)<=45)continue;
   const f=features.get(id);
   if(!lines.has(id))lines.set(id,f.geometry.map(p=>airport.project(...p)));
   const ps=lines.get(id);
   const valid=ps.some((p,i)=>{
    if(!i)return false;
    const start=ps[i-1],len=dist(start,p);
    if(!len)return false;
    const dx=(p.x-start.x)/len,dz=(p.z-start.z)/len;
    const along=v=>(v.x-start.x)*dx+(v.z-start.z)*dz;
    const on=v=>along(v)>=-1.1&&along(v)<=len+1.1&&Math.abs((v.x-start.x)*dz-(v.z-start.z)*dx)<=1.1;
    const advance=along(b)-along(a);
    return on(a)&&on(b)&&(f.tags.oneway==='yes'?advance>=0:f.tags.oneway==='-1'?advance<=0:true);
   });
   if(!valid)throw Error(airport.id+' invalid directed segment '+id+' at '+Math.round(a.x)+','+Math.round(a.z));
  }
 };
}

// Reverse Dijkstra with one label per directed edge. A cheap continuation
// that faces the wrong way does not eliminate other approaches to a junction.
export function arrivalPaths({airport,nodes,reversed,gate,clearance,tail,Heap}){
 const {width,length}=airport.runway,half=width/2;
 const heap=new Heap(),best=new Map(),exits=[],fail={};
 const verify=sourceCheck(airport,nodes);
 const start={i:gate,yaw:heading(nodes[gate],tail[0])};
 heap.push([0,start]);
 while(heap.items.length){
  const [cost,state]=heap.pop(),{i,yaw}=state,b=nodes[i];
  if(state.edge&&cost!==best.get(state.edge))continue;
  for(const edge of reversed[i]){
   const a=nodes[edge.to],dir=heading(a,b),angle=Math.abs(turn(dir,yaw));
   if(angle>122*rad||state.next?.i===edge.to)continue;
   if(Math.abs(a.x)<half+40&&a.z<0&&a.z> -length&&Math.abs(b.x)<Math.abs(a.x)-1)continue;
   const value=cost+edge.cost+35*angle*angle;
   if(value>=(best.get(edge)??Infinity))continue;
   best.set(edge,value);
   const stateIn={i:edge.to,yaw:dir,edge,next:state};
   // Join the outbound source tangent within runway pavement. Never
   // follow surveyed turn-ins backwards across the centreline.
   const limit=half*.65;
   if(Math.abs(a.x)<=limit&&Math.abs(b.x)>limit&&a.z<0&&a.z> -length){
    const x=Math.sign(b.x)*limit,z=a.z+(b.z-a.z)*(x-a.x)/(b.x-a.x);
    const axis=z+Math.min(60,Math.max(0,x*Math.cos(dir)/Math.sin(dir)));
    if(axis> -900||axis< -length+45||Math.abs(dir)>96*rad)continue;
    const source=edge.source,points=[{x:0,z:axis,...source}];
    if(dist({x,z},b)>2)points.push({x,z,...source});
    for(let q=stateIn;q.next;q=q.next)points.push({...nodes[q.next.i],...q.edge.source});
    points.push(...tail);
    const check=rounded(points);
    if(typeof check==='string'){fail[check]=(fail[check]||0)+1;continue;}
    exits.push({ref:source.name,sourceId:source.sourceId,z:check.points[0].z,points:check.points,chain:stateIn,score:value+dir*dir*65+check.burden*15});
    continue;
   }
   heap.push([value,stateIn]);
  }
 }
 const selected=[];
 for(const e of exits.sort((a,b)=>a.score-b.score)){
  if(selected.some(p=>Math.abs(p.z-e.z)<65))continue;
  if(crossesItself(e.points))continue;
  const failure=clearance(e);
  if(failure){fail[failure]=(fail[failure]||0)+1;continue;}
  verify(e.chain);
  delete e.chain;
  delete e.score;
  selected.push(e);
 }
 if(process.env.PILOT_PATH_DEBUG)console.log(airport.id,fail,selected.map(e=>e.ref+Math.round(-e.z)).join(' '));
 return selected.sort((a,b)=>b.z-a.z);
}
