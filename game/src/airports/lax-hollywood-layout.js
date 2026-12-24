import letters from './data/lax-hollywood-sign.json' with {type:'json'};

export const FOOT=.3048, PANEL_HEIGHT=45*FOOT;
const postDepth=.32, braceDepth=3.2;

// Letter-local X points to the reader's right, +Z out of the sign.
// Derive east in the active runway frame, independently of its heading.
export function hollywoodLayout(project,heightAt){
 return letters.map(({letter,longitude,latitude,heading,widthFt,clearance},i)=>{
  const {x,z}=project(longitude,latitude),east=project(longitude+.0001,latitude);
  const angle=Math.atan2(east.z-z,east.x-x)+(heading-180)*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle),width=widthFt*FOOT;
  const point=(u,v)=>({x:x+c*u-s*v,z:z+s*u+c*v});
  function ground(u,v){
   const p=point(u,v);
   return {...p,u,v,y:heightAt(p.x,p.z)};
  }
  // Include both lips of the sheet and the low rail. The L feet and O
  // corners can be on a different terrain triangle than the posts.
  let grade=-Infinity;
  for(let j=0;j<=20;j++)for(const v of [0,-.16])
   grade=Math.max(grade,ground(width*(j/20-.5),v).y);
  const bottom=grade+clearance,topY=bottom+PANEL_HEIGHT;
  const span=width*(letter==='O'||letter==='D' ? .33 : .4);
  const posts=(letter==='W'||letter==='Y'?[-span,0,span]:[-span,span]).map(u=>({
   foot:ground(u,-postDepth),anchor:ground(u,-braceDepth),
  }));
  const baseY=Math.min(...posts.flatMap(p=>[p.foot.y,p.anchor.y]))-.25;
  const depth=braceDepth+.25,center=point(0,-depth/2);
  const obstacle={id:'hollywood-'+(i+1),name:'Hollywood Sign · '+letter,kind:'landmark',
   cx:center.x,cz:center.z,width,depth,angle,baseY,topY,height:topY-baseY};
  return {letter,width,x,z,angle,bottom,topY,posts,obstacle};
 });
}
