// Split long faces along common lattice planes, including holes' boundaries.
// Clip the convex pieces before triangulation so a long narrow channel costs
// O(length/step), rather than the area of its axis-aligned bounding box.
export function surfaceTriangles(positions,step=500,uv=null){
 const vertices=[],texcoords=[];
 function emit(poly){
  for(const axis of [0,2]){
   let lo=Infinity,hi=-Infinity;
   for(const p of poly){lo=Math.min(lo,p[axis]);hi=Math.max(hi,p[axis]);}
   if(hi-lo<=step)continue;
   const cut=Math.round((lo+hi)/(2*step))*step;
   const left=[],right=[];
   let a=poly.at(-1);
   for(const b of poly){
    if((a[axis]-cut)*(b[axis]-cut)<0){
     const t=(cut-a[axis])/(b[axis]-a[axis]);
     const q=a.map((v,i)=>i===axis?cut:v+t*(b[i]-v));
     left.push(q);right.push(q);
    }
    if(b[axis]<=cut)left.push(b);
    if(b[axis]>=cut)right.push(b);
    a=b;
   }
   emit(left);emit(right);return;
  }
  for(let j=2;j<poly.length;j++)for(const p of [poly[0],poly[j-1],poly[j]]){
   vertices.push(p[0],p[1],p[2]);
   if(uv)texcoords.push(p[3],p[4]);
  }
 }
 for(let i=0;i<positions.length;i+=9){
  const poly=[];
  for(let j=i;j<i+9;j+=3){
   const p=[positions[j],positions[j+1],positions[j+2]];
   if(uv)p.push(uv[j/3*2],uv[j/3*2+1]);
   poly.push(p);
  }
  emit(poly);
 }
 return {vertices,texcoords};
}
