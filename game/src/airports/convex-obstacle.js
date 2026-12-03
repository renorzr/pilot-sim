// Shared convex parts for authored scenery. Rendering triangulates these faces;
// camera rays and swept aircraft probes clip against the same outward planes.
export function convexPart(name,vertices,faces,material='glass',extra={}){
 const center=vertices.reduce((a,p)=>a.map((v,i)=>v+p[i]/vertices.length),[0,0,0]),planes=[],triangles=[],faceMaterials=[];
 for(const [faceIndex,source]of faces.entries()){
  let face=source.slice(),a=vertices[face[0]],b=vertices[face[1]],c=vertices[face[2]],u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...n);
  if(length<1e-9)continue;n=n.map(x=>x/length);let d=n.reduce((sum,x,i)=>sum+x*a[i],0);
  if(n.reduce((sum,x,i)=>sum+x*center[i],0)>d){n=n.map(x=>-x);d=-d;face.reverse();}
  if(!planes.some(p=>Math.hypot(p[0]-n[0],p[1]-n[1],p[2]-n[2])<1e-7&&Math.abs(p[3]-d)<1e-6))planes.push([...n,d]);
  for(let j=1;j<face.length-1;j++){triangles.push(face[0],face[j],face[j+1]);faceMaterials.push(extra.faceMaterials?.[faceIndex]??material);}
 }
 return{name,vertices,triangles,planes,material,...extra,triangleMaterials:faceMaterials};
}

export function convexEntry(a,b,planes,horizontal=0,vertical=0){
 let lo=0,hi=1;
 for(const[nx,ny,nz,d]of planes){
  const limit=d+horizontal*Math.hypot(nx,nz)+vertical*Math.abs(ny),start=nx*a.x+ny*a.y+nz*a.z-limit,delta=nx*(b.x-a.x)+ny*(b.y-a.y)+nz*(b.z-a.z);
  if(Math.abs(delta)<1e-12){if(start>1e-7)return null;continue;}
  const t=-start/delta;if(delta<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi+1e-9)return null;
 }
 return lo<=1&&hi>=0?Math.max(0,lo):null;
}
