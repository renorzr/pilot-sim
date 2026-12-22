export const RIVER_OFFSET=.015;

// Linear sections [x, near station, far station] in runway metres.
// Keep end caps in the outline too, including the narrow eastern tip.
export function section(sections,x){
 for(let i=1;i<sections.length;i++){
  const [a,b,c]=sections[i-1],[d,e,f]=sections[i];
  if(x>=a&&x<=d){
   const t=(x-a)/(d-a);
   return [b+t*(e-b),c+t*(f-c)];
  }
 }
}
function outline(rows){
 return [...rows.map(([x,a])=>[x,a]),...rows.slice().reverse().map(([x,,b])=>[x,b])];
}
export function edges(poly){
 return poly.map((p,i)=>[p,poly[(i+1)%poly.length]]);
}
export function intersections(lines,a,b){
 const dx=b.x-a.x,ds=a.z-b.z,cuts=[];
 for(const [[x,s],[u,v]] of lines){
  const det=dx*(v-s)-ds*(u-x);
  if(!det)continue;
  const t=((x-a.x)*(v-s)-(s+a.z)*(u-x))/det;
  const k=((x-a.x)*ds-(s+a.z)*dx)/det;
  if(t>=0&&t<=1&&k>=0&&k<=1)cuts.push(t);
 }
 return cuts;
}
export function floodplain({field,river}){
 const banks=river.map(([x,s,w],i)=>{
  const [a,b]=river[i-1]??river[i],[c,d]=river[i+1]??river[i];
  const scale=w/Math.hypot(c-a,d-b),dx=(d-b)*scale,ds=(a-c)*scale;
  return [[x-dx,s-ds],[x+dx,s+ds]];
 });
 const shore=edges([...banks.map(p=>p[0]),...banks.slice().reverse().map(p=>p[1])]);
 const boundary=edges(outline(field.sections));
 // Limit point-in-water rays to the edges spanning their station.
 const bands=new Map(),empty=[];
 for(const line of shore){
  const [[,a],[,b]]=line;
  for(let k=Math.floor(Math.min(a,b)/100);k<=Math.floor(Math.max(a,b)/100);k++){
   if(!bands.has(k))bands.set(k,[]);
   bands.get(k).push(line);
  }
 }
 function inRiver(x,z){
  if(x<100||x>4000)return false;
  let inside=false;
  for(const [[a,b],[c,d]] of bands.get(Math.floor(-z/100))??empty)
   if((b>-z)!==(d>-z)&&x<a+(c-a)*(-z-b)/(d-b))inside=!inside;
  return inside;
 }
 function inField(x,s){
  const span=section(field.sections,x);
  return !!span&&s>=span[0]&&s<=span[1];
 }
 function crossing(a,b){
  if(inRiver(a.x,a.z))return 0;
  if(Math.max(a.x,b.x)<100)return Infinity;
  return Math.min(...intersections(shore,a,b));
 }
 return {shoreCuts:(a,b)=>Math.max(a.x,b.x)<100?[]:intersections(shore,a,b),banks,inRiver,inField,crossing,cuts:(a,b)=>intersections(boundary,a,b)};
}
