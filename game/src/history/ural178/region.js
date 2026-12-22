// The event frame uses right/station coordinates. Keep breaklines in the
// surveyed core, then grade out to the DEM on a common 250 m lattice.
export function regionalHeight({radius,step,dm},origin,profile){
 const n=2*radius/step+1;
 if(radius!==35000||step!==250||dm.length!==n*n||!dm.every(v=>Number.isInteger(v)&&v>0&&v<5000))
  throw Error('Invalid UUBW terrain');
 const grid=new Float32Array(dm.length);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=i*step-radius,s=j*step-radius;
  const t=Math.min(1,Math.max(0,-2250-s,s-10750,-2750-x,x-4000)/1000);
  const k=j*n+i;
  grid[k]=profile(x,-s)*(1-t)+t*(dm[k]/10-origin);
 }
 // Same diagonal as PlaneGeometry and the fine-ground quads.
 return (x,z)=>{
  if(x>=-2750&&x<=4000&&z<=2250&&z>=-10750)return profile(x,z);
  const uv=q=>Math.max(0,Math.min(n-1,(radius+q)/step));
  const a=uv(x),b=uv(-z),i=Math.min(n-2,Math.floor(a)),j=Math.min(n-2,Math.floor(b));
  const u=a-i,v=b-j,k=i+j*n;
  return grid[k]*(1-Math.max(u,v))+grid[k+n+1]*Math.min(u,v)+grid[k+(u>v?1:n)]*Math.abs(u-v);
 };
}

// Butt-ended footprints, identical to the union of the rendered strokes.
export function containsStrip(paths,x,s,clearance=0){
 return paths.some(([a,b,c,d,w])=>{
  const dx=c-a,ds=d-b,l=dx*dx+ds*ds,t=((x-a)*dx+(s-b)*ds)/l;
  return t>=0&&t<=1&&Math.abs((x-a)*ds-(s-b)*dx)<=(w/2+clearance)*Math.sqrt(l);
 });
}
