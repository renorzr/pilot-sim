// Offline equirectangular map. Longitudes unwrap around the displayed meridian
// so trans-Pacific routes cross the Pacific and source land rings keep seams.
const rad=Math.PI/180,deg=180/Math.PI;
export const longitudeNear=(longitude,center)=>center+((longitude-center+180)%360+360)%360-180;
export function greatCircle(a,b,steps=72){
 const vector=p=>{const lon=p.longitude*rad,lat=p.latitude*rad;return[Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat)];},u=vector(a),v=vector(b),angle=Math.acos(Math.max(-1,Math.min(1,u.reduce((s,x,i)=>s+x*v[i],0)))),sin=Math.sin(angle);
 return Array.from({length:steps+1},(_,i)=>{const t=i/steps,p=sin>1e-7?u.map((x,j)=>(Math.sin((1-t)*angle)*x+Math.sin(t*angle)*v[j])/sin):u.map((x,j)=>x*(1-t)+v[j]*t);return[Math.atan2(p[1],p[0])*deg,Math.atan2(p[2],Math.hypot(p[0],p[1]))*deg];});
}
function unwrap(points,center){let previous=center;return points.map(([lon,lat])=>{const x=longitudeNear(lon,previous);previous=x;return[x,lat];});}
function clipEdge(points,boundary,lower){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],ia=lower?a[0]>=boundary:a[0]<=boundary,ib=lower?b[0]>=boundary:b[0]<=boundary;if(ia)out.push(a);if(ia!==ib){const t=(boundary-a[0])/(b[0]-a[0]);out.push([boundary,a[1]+(b[1]-a[1])*t]);}}return out;}
export function mapLandRings(rings,west,east){const center=(west+east)/2,out=[];for(const ring of rings){const p=unwrap(ring,center);for(const shift of[-360,0,360]){const moved=p.map(([lon,lat])=>[lon+shift,lat]);if(Math.max(...moved.map(p=>p[0]))<west||Math.min(...moved.map(p=>p[0]))>east)continue;const clipped=clipEdge(clipEdge(moved,west,true),east,false);if(clipped.length>=3)out.push(clipped);}}return out;}
// Split in travel order. A seam has two screen positions at the same distance.
export function mapRouteSegments(points,center){
 if(!points.length)return [];
 const wrap=([lon,lat])=>[longitudeNear(lon,center),lat];
 let line=[wrap(points[0])];
 const parts=[];
 for(let i=1;i<points.length;i++){
  const [x,y]=line.at(-1),[nx,ny]=wrap(points[i]);
  if(Math.abs(nx-x)>180){
   const shift=nx<x?360:-360,edge=center+shift/2;
   const lat=y+(ny-y)*(edge-x)/(nx+shift-x);
   if(x!==edge)line.push([edge,lat]);
   if(line.length>1)parts.push(line);
   line=[[edge-shift,lat]];
  }
  line.push([nx,ny]);
 }
 if(line.length>1)parts.push(line);
 return parts;
}

// Distances are in projected SVG units, excluding moves between subpaths.
export function measureMapRoute(segments,project){
 let length=0;
 const parts=[];
 for(const segment of segments){
  const start=length,edges=[];
  let a=project(...segment[0]),d=`M${a.x},${a.y}`;
  for(const point of segment.slice(1)){
   const b=project(...point),dx=b.x-a.x,dy=b.y-a.y,size=Math.hypot(dx,dy);
   if(!size)continue;
   edges.push({x:a.x,y:a.y,dx,dy,start:length,size,heading:Math.atan2(dy,dx)*deg});
   length+=size;
   d+=`L${b.x},${b.y}`;
   a=b;
  }
  if(!edges.length)continue;
  // Extend the end tangents so a gradient can enter and leave the part.
  function sample(distance){
   const edge=edges.find(e=>distance<e.start+e.size)??edges.at(-1);
   const t=(distance-edge.start)/edge.size;
   return {x:edge.x+edge.dx*t,y:edge.y+edge.dy*t,heading:edge.heading};
  }
  parts.push({d,start,end:length,sample});
 }
 function sample(distance){
  const part=parts.find(p=>distance<p.end)??parts.at(-1);
  return part?.sample(Math.max(0,Math.min(length,distance)));
 }
 return {parts,length,sample};
}
export function routeMapBounds(points,focus){
 if(!focus)return{west:0,east:360,south:-90,north:90};
 const unwrapped=unwrap(points,points[0][0]),xs=unwrapped.map(p=>p[0]),ys=unwrapped.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),padX=Math.max(.06,(maxX-minX)*.16),padY=Math.max(.06,(maxY-minY)*.18);
 return{west:minX-padX,east:maxX+padX,south:Math.max(-90,minY-padY),north:Math.min(90,maxY+padY)};
}
// The whole globe and a focused route share a single scale in CSS pixels.
// Only a focused view needs room for pins above the route.
export function mapViewport(view,width,height,focused){
 const compact=height<360||width<600;
 const margin=focused?(compact?28:44):Math.min(width,height)*.018;
 const scale=Math.min(Math.max(1,width-2*margin)/(view.east-view.west),
                      Math.max(1,height-2*margin)/(view.north-view.south));
 return {compact,scale,cx:(view.west+view.east)/2,cy:(view.north+view.south)/2};
}
export function placeMapLabels(markers,width,height,{widthFor=()=>35,heightFor=()=>15,pinHeight=0}={}){
 const occupied=markers.map(p=>({left:p.x-13,right:p.x+13,top:p.y-(p.pin&&pinHeight||13),bottom:p.y+13}));
 const labels={};
 for(const m of markers){
  const w=widthFor(m),h=heightFor(m);
  // Search outwards in rows, keeping the entire touch rectangle clear of
  // other labels and markers. Clamp the candidates at the viewport edges.
  let best;
  for(let ring=0;ring<=6;ring++){
   for(let row=-ring;row<=ring;row++){
    for(let col=-ring;col<=ring;col++){
     if(Math.max(Math.abs(row),Math.abs(col))!==ring)continue;
     const x=Math.max(2,Math.min(width-w-2,m.x-w/2+col*(w/2+8)));
     const y=Math.max(h+2,Math.min(height-2,m.y+h/2+row*(h/2+8)));
     const box={left:x-2,right:x+w+2,top:y-h-2,bottom:y+2};
     const overlaps=occupied.filter(o=>box.left<o.right&&box.right>o.left&&box.top<o.bottom&&box.bottom>o.top).length;
     const distance=Math.hypot(x+w/2-m.x,y-h/2-m.y);
     if(!best||overlaps<best.overlaps||(overlaps===best.overlaps&&distance<best.distance)){
      best={x,y,box,overlaps,distance};
     }
    }
   }
   if(!best.overlaps)break;
  }
  labels[m.id]={x:best.x,y:best.y};
  occupied.push(best.box);
 }
 return labels;
}
// Shrink clustered hit circles so a later airport never steals its neighbour's
// centre on compact screens. Labels and the city buttons remain clickable.
export function mapMarkerRadii(markers){return Object.fromEntries(markers.map(p=>{const nearest=Math.min(...markers.filter(q=>q.id!==p.id).map(q=>Math.hypot(q.x-p.x,q.y-p.y)));return[p.id,{hit:Math.min(13,nearest*.45),dot:Math.min(6,nearest*.35)}];}));}
