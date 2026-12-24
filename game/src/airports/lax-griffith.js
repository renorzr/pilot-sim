// Local x is true east, z is south. Origin at the midpoint of the telescope towers.
export const griffithId='way/422130705';
const name='Griffith Observatory';
export const griffithDetailRange=420;
export function griffithSite(project,heightAt){
 const lon=-118.30037,lat=34.11837,origin=project(lon,lat),east=project(lon+.001,lat);
 const angle=Math.atan2(east.z-origin.z,east.x-origin.x),c=Math.cos(angle),s=Math.sin(angle);
 const point=(x,z)=>({x:origin.x+c*x-s*z,z:origin.z+s*x+c*z});
 function ground(x,z){const p=point(x,z);return heightAt(p.x,p.z);}
 // The coarse ridge slopes down towards the southwest. Keep a level lawn
 // above the high corner and step down on the west and south faces.
 const decks=[
  [0,1,78,22,0],[0,18,39,14,-.1],[28.5,17,18,12,-.3],
  [-29,18,19,14,-3.6],[0,29,36,9,-.15],[0,29,38,38,-.25,true],
  [0,-15,32,10,-.25],
 ].map(([x,z,w,d,y,round])=>{
  const samples=[];
  for(let i=0;i<64;i++){
   const a=Math.PI*i/32,u=Math.cos(a),v=Math.sin(a),k=round?1:Math.max(Math.abs(u),Math.abs(v));
   samples.push(ground(x+w*u/(2*k),z+d*v/(2*k)));
  }
  return{x,z,w,d,y,round,low:Math.min(...samples)-.6,high:Math.max(...samples)};
 });
 const grade=Math.max(...decks.map(t=>t.high-t.y))+.35;
 const colliders=[];
 function solid(id,x,z,w,d,bottom,top,round=false){
  const p=point(x,z),baseY=grade+bottom,topY=grade+top;
  const b={id:griffithId+'/'+id,name,kind:'landmark',cx:p.x,cz:p.z,width:w,depth:d,angle,baseY,topY,height:topY-baseY};
  if(round){
   const ring=[];
   for(let i=0;i<48;i++){
    const a=Math.PI*i/24,q=point(x+w/2*Math.cos(a),z+d/2*Math.sin(a));
    ring.push(q.x,q.z);
   }
   b.rings=[ring];
  }
  colliders.push(b);
 }
 decks.forEach((t,i)=>solid('deck-'+i,t.x,t.z,t.w,t.d,t.low-grade,t.y,t.round));
 solid('wings',0,0,59,12.6,0,8.5);
 solid('hall',0,14,32,12,-.2,8.2);
 solid('cafe',-16,18,7,14,-3.6,7.9);
 solid('east',29,17,13.2,12.2,-.3,4.25);
 solid('entry',0,0,21,18,0,10.5);
 solid('rotunda',0,0,13,13,10,13,true);
 const monumentBase=ground(0,-57)-grade;
 solid('plinth',0,-57,8,8,monumentBase-.7,monumentBase+.8,true);
 solid('monument',0,-57,3.7,3.7,monumentBase-.7,monumentBase+11,true);
 const domes=[{x:0,z:29,r:15.4,h:77*.3048,rise:11.6},
  ...[-29.25,29.25].map(x=>({x,z:0,r:6.7,h:55*.3048,rise:6.3}))];
 for(const {x,z,r,h,rise} of domes){
  const y=h-rise;
  solid('drum-'+x,x,z,r*2,r*2,-.3,y,true);
  // Three decreasing circular sections approximate the shell for swept probes.
  for(let i=0;i<3;i++){
   const d=2*r*Math.sqrt(1-(i/3)**2);
   solid('dome-'+x+'-'+i,x,z,d,d,y+i*rise/3,y+(i+1)*rise/3,true);
  }
 }
 return{origin,angle,point,grade,ground,monumentBase,decks,domes,colliders,record:{id:griffithId,name,...point(0,29),y:grade,height:domes[0].h}};
}

// Apply after both decode and cache restoration. Preserve source indices,
// including those used by district batches and night-window sampling.
export function replaceGriffith(data){
 const tile=data.manifest.tiles.find(t=>t.id==='12:6');
 if(!tile)return data;
 const removed=new Set();
 for(let i=tile.start;i<tile.start+tile.count;i++){
  const {id}=data.building(i,false);
  if(id===griffithId||id.startsWith(griffithId+'/'))removed.add(i);
 }
 if(!removed.size)return data;
 return{...data,
  modelRevision:t=>(t.members||[t]).includes(tile)?'/griffith-1':'',
  building(i,...args){
   const b=data.building(i,...args);
   return removed.has(i)?{...b,height:0,topY:b.baseY}:b;
  },
  *candidates(...args){for(const b of data.candidates(...args))if(!removed.has(b.index))yield b;},
 };
}
