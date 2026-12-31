import test from 'node:test';
import assert from 'node:assert/strict';
import {greatCircle,mapLandRings,mapRouteSegments,measureMapRoute,routeMapBounds,mapViewport,longitudeNear,placeMapLabels,mapMarkerRadii} from '../src/airports/map-projection.js';
const places=[['pkx',116.41,39.51],['hgh',120.43,30.23],['sin',103.99,1.35],['kix',135.24,34.43],['jfk',-73.78,40.64],['lax',-118.41,33.94]],airport=([id,longitude,latitude])=>({id,longitude,latitude});
test('trans-Pacific great-circle route crosses the date line and bows north',()=>{const a=airport(places[3]),b=airport(places[5]),route=greatCircle(a,b);assert(Math.abs(route[0][0]-a.longitude)<1e-8);assert(Math.abs(route.at(-1)[0]-b.longitude)<1e-8);assert(route.some(p=>Math.abs(p[0])>179));assert(Math.max(...route.map(p=>p[1]))>45);const lines=mapRouteSegments(route,180);assert.equal(lines.length,1);assert(lines[0].every(p=>p[0]>=0&&p[0]<=360));for(let i=1;i<lines[0].length;i++)assert(Math.abs(lines[0][i][0]-lines[0][i-1][0])<5);});
test('a seam-crossing land polygon is clipped into narrow edge fragments, without filling the world',()=>{const rings=mapLandRings([[[-10,0],[10,0],[10,10],[-10,10],[-10,0]]],0,360);assert.equal(rings.length,2);for(const ring of rings){const xs=ring.map(p=>p[0]);assert(Math.max(...xs)-Math.min(...xs)<=10);assert(ring.every(p=>p[0]>=0&&p[0]<=360));}});
test('route focus contains all arc samples, including high-latitude transoceanic arcs',()=>{for(const a of places.map(airport))for(const b of places.map(airport).filter(b=>b.id!==a.id)){const p=greatCircle(a,b),bounds=routeMapBounds(p,true),center=(bounds.west+bounds.east)/2;for(const[lon,lat]of p){const x=longitudeNear(lon,center);assert(x>=bounds.west&&x<=bounds.east);assert(lat>=bounds.south&&lat<=bounds.north);}}});
test('six airport labels remain inside the map and separated at desktop and compact sizes',()=>{for(const[width,height]of[[680,260],[430,180],[330,270]]){const b=routeMapBounds([],false),scale=Math.min(width/360,height/150),markers=places.map(([id,lon,lat])=>({id,x:width/2+(longitudeNear(lon,180)-180)*scale,y:height/2-(lat-15)*scale})),labels=placeMapLabels(markers,width,height),values=Object.values(labels);assert.equal(values.length,6);for(const p of values)assert(p.x>=0&&p.x+35<=width&&p.y>=15&&p.y<=height);for(let i=0;i<values.length;i++)for(let j=i+1;j<values.length;j++){const a=values[i],b=values[j];assert(Math.abs(a.x-b.x)>=35||Math.abs(a.y-b.y)>=15,JSON.stringify({width,a,b}));}}});

test('compact airport hit regions never cover a neighbouring airport centre',()=>{for(const width of[180,330,680]){const scale=width/360,markers=places.map(([id,lon,lat])=>({id,x:longitudeNear(lon,180)*scale,y:-lat*scale})),radii=mapMarkerRadii(markers);for(const p of markers)for(const q of markers.filter(q=>q.id!==p.id)){const d=Math.hypot(p.x-q.x,p.y-q.y);assert(radii[p.id].hit<d&&radii[p.id].dot<d);}}});

test('projected distance, not point index, controls position and tangent in both directions',()=>{
 const points=[[0,0],[1,0],[1,0],[1,10]],project=(x,y)=>({x:x*5,y:0-y});
 const route=measureMapRoute([points],project),reverse=measureMapRoute([points.toReversed()],project);
 assert.equal(route.length,15);
 assert.deepEqual(route.sample(2.5),{x:2.5,y:0,heading:0});
 assert.deepEqual(route.sample(route.length/3),{x:5,y:0,heading:-90});
 assert.deepEqual(route.sample(route.length*2/3),{x:5,y:-5,heading:-90});
 assert.deepEqual(reverse.sample(reverse.length/3),{x:5,y:-5,heading:90});
 assert.equal(reverse.sample(13).heading,180);
 assert.equal(measureMapRoute([[[1,2],[1,2]]],project).length,0);
});

test('seam fragments retain travel order and never add the gap to the path length',()=>{
 const points=[[170,5],[175,5],[-175,5],[-170,5]];
 for(const direction of [1,-1]){
  const segments=mapRouteSegments(direction===1?points:points.toReversed(),0);
  const route=measureMapRoute(segments,(x,y)=>({x,y}));
  assert.equal(route.parts.length,2);
  assert.equal(route.length,20);
  assert.equal(route.sample(0).x,170*direction);
  assert.equal(route.sample(9).x,179*direction);
  assert.equal(route.sample(10).x,-180*direction);
  assert.equal(route.sample(11).x,-179*direction);
  assert.equal(route.sample(20).x,-170*direction);
  for(const distance of [9,10,11])assert.equal(route.sample(distance).heading,direction===1?0:180);
  // A flash spanning the seam must reach both edge points at once.
  const [a,b]=route.parts;
  assert.equal(a.sample(10).x,180*direction);
  assert.equal(b.sample(10).x,-180*direction);
 }
});

test('world fit uses the available width and keeps the poles visible after rotation or reset',()=>{
 const world={...routeMapBounds([],false),west:-30,east:330};
 for(const [width,height] of [[382,210],[510,242],[355,190],[920,470]]){
  const fit=mapViewport(world,width,height,false);
  assert.equal(fit.cx,150);
  assert.equal(fit.cy,0);
  assert(360*fit.scale<=width&&360*fit.scale>=width*.9);
  assert(180*fit.scale<=height);
  const focused=routeMapBounds(greatCircle(airport(places[0]),airport(places[1])),true);
  assert(mapViewport(focused,width,height,true).scale>fit.scale);
  assert.deepEqual(mapViewport(world,width,height,false),fit);
 }
});

test('compact city label targets stay separate from each other and all nine city centres',()=>{
 const cities=[...places,['ctu',103.95,30.57],['sha',121.33,31.2],['hkg',113.91,22.31]];
 for(const [width,height] of [[300,168],[355,188],[382,210],[510,242]]){
  const {scale}=mapViewport(routeMapBounds([],false),width,height,false);
  const markers=cities.map(([id,lon,lat])=>({id,x:width/2+(longitudeNear(lon,150)-150)*scale,y:height/2-lat*scale}));
  const widthFor=m=>['sin','lax'].includes(m.id)?52:44;
  const labels=placeMapLabels(markers,width,height,{widthFor,heightFor:()=>32});
  for(const a of markers){
   const p=labels[a.id];
   assert(p.x>=0&&p.x+widthFor(a)<=width&&p.y>=32&&p.y<=height);
   for(const b of markers){
    assert(b.x<p.x||b.x>p.x+widthFor(a)||b.y<p.y-32||b.y>p.y);
    if(a===b)continue;
    const q=labels[b.id];
    assert(p.x+widthFor(a)<=q.x||q.x+widthFor(b)<=p.x||Math.abs(p.y-q.y)>=32,`${width}: ${a.id}/${b.id}`);
   }
  }
 }
});
