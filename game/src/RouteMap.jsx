import {useCallback,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Airplane,GlobeHemisphereEast,Minus,Plus,Crosshair} from '@phosphor-icons/react';
import {MenuButton} from './MenuComponents.jsx';
import {t} from './i18n/index.js';
import {longitudeNear,greatCircle,mapLandRings,mapRouteSegments,measureMapRoute,routeMapBounds,placeMapLabels,mapMarkerRadii} from './airports/map-projection.js';
import land from './airports/data/world-land.json' with {type:'json'};

export const focusRoute=(a,b)=>routeMapBounds(greatCircle(a.data.airport,b.data.airport),true);
// Put the world seam in the Atlantic, away from the selectable cities.
const world={...routeMapBounds([],false),west:-30,east:330};
const coordinates=ap=>ap.data.airport;

function AnimatedRoute({route,compact,focused}){
 const id=useId(),plane=useRef(null),layer=useRef(null),start=useRef(null);
 const band=route.length*.23,strokeWidth=compact?2.5:4;
 useLayoutEffect(()=>{
  if(!route.length)return;
  start.current??=performance.now();
  const gradients=layer.current.querySelectorAll('linearGradient');
  const flashes=layer.current.querySelectorAll('.route-flash');
  let frame,wake;
  function draw(){
   const elapsed=performance.now()-start.current;
   if(plane.current){
    const {x,y,heading}=route.sample(route.length*(1+(elapsed%20000)/20000)/3);
    plane.current.setAttribute('transform',`translate(${x} ${y}) rotate(${heading+90}) scale(${compact?.72:1})`);
   }
   const phase=elapsed%3000;
   const front=phase/1000*(route.length+band),back=front-band;
   route.parts.forEach((part,i)=>{
    const flash=flashes[i];
    if(phase>=1000||front<=part.start||back>=part.end){
     if(!flash.style.display)flash.style.display='none';
     return;
    }
    flash.style.display='';
    // Bound the gradient by arc length even where the route bends back.
    flash.setAttribute('stroke-dashoffset',part.start-back);
    const a=part.sample(back),b=part.sample(front),gradient=gradients[i];
    gradient.setAttribute('x1',a.x);
    gradient.setAttribute('y1',a.y);
    gradient.setAttribute('x2',b.x);
    gradient.setAttribute('y2',b.y);
   });
   if(!focused&&phase>=1000)wake=setTimeout(draw,3000-phase);
   else frame=requestAnimationFrame(draw);
  }
  draw();
  return ()=>{cancelAnimationFrame(frame);clearTimeout(wake);};
 },[route,compact,focused,band]);
 // Keep moving strokes on a separate layer so repaints skip the detailed coastline.
 return <g ref={layer} pointerEvents="none" fill="none" style={{willChange:'transform'}}>
  {route.parts.map(({d},i)=><g key={i}>
   <defs>
    <linearGradient id={`${id}-flash-${i}`} gradientUnits="userSpaceOnUse">
     <stop stopColor="#0063fa" stopOpacity="0"/>
     <stop offset=".34" stopColor="#72d7ff" stopOpacity=".8"/>
     <stop offset=".575" stopColor="white"/>
     <stop offset=".75" stopColor="white"/>
     <stop offset=".87" stopColor="#95e5ff"/>
     <stop offset="1" stopColor="#0063fa" stopOpacity="0"/>
    </linearGradient>
   </defs>
   <path d={d} stroke="white" strokeWidth={compact?5:8}/>
   <path className="route-line" d={d} stroke="#0063fa" strokeWidth={strokeWidth}/>
   <path className="route-flash" d={d} stroke={`url(#${id}-flash-${i})`} strokeWidth={strokeWidth} strokeDasharray={`${band} ${route.length*2}`}/>
  </g>)}
  {focused&&<g className="route-plane" ref={plane}>
   <Airplane x="-20" y="-20" size={40} weight="fill" color="#0063fa" stroke="white" strokeWidth="12"/>
  </g>}
 </g>;
}

export function RouteMap({cities,origin,destination,slot,bounds,changeBounds,availability,chooseCity}){
 const frame=useRef(null);
 const [{width,height},resize]=useState({width:900,height:500});
 useLayoutEffect(()=>{
  const observer=new ResizeObserver(([{contentRect:r}])=>resize({width:r.width,height:r.height}));
  observer.observe(frame.current);
  return ()=>observer.disconnect();
 },[]);
 const compact=height<360||width<600;
 const view=bounds||world,cx=(view.west+view.east)/2,cy=(view.north+view.south)/2;
 const margin=compact?20:44,w=Math.max(60,width-margin*2),h=Math.max(45,height-margin*2);
 const scale=Math.min(w/(view.east-view.west),h/(view.north-view.south));
 const point=useCallback((lon,lat)=>({x:width/2+(lon-cx)*scale,y:height/2-(lat-cy)*scale}),[width,height,cx,cy,scale]);
 const project=({longitude,latitude})=>point(longitudeNear(longitude,cx),latitude);
 // Keep land in geographic units. Resizing and zooming need only change
 // the transform, and the cut stays opposite the current meridian.
 const coast=useMemo(()=>mapLandRings(land.rings,cx-180,cx+180).map(r=>'M'+r.join('L')+'Z').join(''),[cx]);
 const route=useMemo(()=>{
  const arc=greatCircle(coordinates(origin),coordinates(destination));
  return measureMapRoute(mapRouteSegments(arc,cx),point);
 },[origin,destination,cx,point]);
 const selecting=slot==='destination';
 const markers=cities.flatMap(city=>{
  const endpoints=[origin,destination].filter(ap=>city.airports.includes(ap));
  // A local transfer needs two separate pins, even in a single city.
  const split=endpoints.length===2&&bounds;
  return (split?endpoints:[endpoints[0]]).map(ap=>{
   const position=ap?coordinates(ap):city;
   const pin=!!ap&&(!selecting||ap===origin);
   const reachable=selecting&&city.airports.some(item=>availability.get(item.id)?.available);
   const name=pin&&bounds?t(ap.shortName):t(city.name);
   const label=pin&&bounds?(compact?ap.iata:name+'  '+ap.iata):name;
   return {id:split?ap.id:city.id,city,ap,pin,reachable,label,...project(position)};
  });
 }).filter(m=>m.x>=6&&m.x<=width-6&&m.y>=6&&m.y<=height-6)
  .sort((a,b)=>Number(Boolean(b.pin))-Number(Boolean(a.pin)));
 const font=compact?11:Math.min(18,Math.max(13,width/64));
 const textWidth=m=>Array.from(m.label).reduce((n,c)=>n+(/\p{Script=Han}/u.test(c)?1:.61)*font,0)+(m.pin?18:2);
 const labels=placeMapLabels(markers,width,height,{widthFor:textWidth,heightFor:m=>font+(m.pin?10:3)});
 const radii=mapMarkerRadii(markers);
 function zoom(factor){
  const dx=(view.east-view.west)*factor/2,dy=(view.north-view.south)*factor/2;
  if(dx>=180||dy>=90)return changeBounds(null);
  const x=bounds?cx:coordinates(origin).longitude;
  const y=Math.max(-90+dy,Math.min(90-dy,bounds?cy:coordinates(origin).latitude));
  changeBounds({west:x-dx,east:x+dx,south:y-dy,north:y+dy});
 }
 return <>
  <div className="route-viewport" ref={frame}>
   <svg className="world-route-map" role="group" aria-label="世界机场航线地图" viewBox={`0 0 ${width} ${height}`}>
    <defs>
     <linearGradient id="map-land" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#bedad3"/><stop offset=".55" stopColor="#dfebd7"/><stop offset="1" stopColor="#afcfcc"/></linearGradient>
     <pattern id="map-grid" width="96" height="96" patternUnits="userSpaceOnUse"><path d="M96 0H0V96" stroke="#517e9e" strokeOpacity=".18" fill="none"/></pattern>
    </defs>
    <path d={coast} transform={`translate(${width/2-cx*scale} ${height/2+cy*scale}) scale(${scale} ${-scale})`} fill="url(#map-land)" stroke="#f3fcff" vectorEffect="non-scaling-stroke" strokeWidth="2"/>
    <rect x={-width} y={-height} width={width*3} height={height*3} fill="url(#map-grid)"/>
    {!selecting&&<AnimatedRoute key={origin.id+'-'+destination.id} route={route} compact={compact} focused={!!bounds}/>}
    {markers.map(m=>{
     const label=labels[m.id],r=radii[m.id],color=m.pin?'#005efa':m.reachable?'#007768':'#49617c';
     const pinSize=compact?10:15;
     const labelWidth=textWidth(m),labelHeight=font+10;
     return <g key={m.id} data-menu-focus data-city-id={m.city.id} data-airport-id={m.city.airports.length===1?m.city.airports[0].id:undefined}
      data-pin={m.pin?m.ap.id:undefined} data-reachable={m.reachable} role="button" tabIndex="0"
      aria-label={m.label} className="route-marker" onClick={()=>chooseCity(m.city)}
      onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();chooseCity(m.city);}}}>
      {!bounds&&<line x1={m.x} y1={m.y} x2={label.x+labelWidth/2} y2={label.y-font/2} stroke={color} strokeOpacity=".5" pointerEvents="none"/>}
      {m.pin&&bounds&&<path transform={`translate(${m.x} ${m.y}) scale(${pinSize/15})`} d="M0 0Q-15 -13 -15 -23A15 15 0 1 1 15 -23Q15 -13 0 0Z" fill={color} stroke="white" strokeWidth="2"/>}
      <circle cx={m.x} cy={m.y} r={r.hit} fill="transparent"/>
      <circle cx={m.x} cy={m.y-(m.pin&&bounds?pinSize*1.52:0)} r={m.pin&&bounds?pinSize*.4:r.dot} fill={m.pin&&bounds?'white':color} stroke="white" strokeWidth="1.6"/>
      <g className="marker-label">
       {m.pin&&<rect x={label.x} y={label.y-labelHeight+3} width={labelWidth} height={labelHeight} rx={labelHeight/2} fill="white"/>}
       <text x={label.x+labelWidth/2} y={label.y-(m.pin?3:0)} textAnchor="middle" fill={m.pin?'#072448':color} fontSize={font} fontWeight="700">{m.label}</text>
      </g>
     </g>;
    })}
   </svg>
  </div>
  <div className="map-tools">
   <MenuButton aria-label="放大地图" disabled={view.east-view.west<.05} onClick={()=>zoom(.6)}><Plus/></MenuButton>
   <MenuButton aria-label="缩小地图" disabled={!bounds} onClick={()=>zoom(1/.6)}><Minus/></MenuButton>
   <MenuButton className="map-zoom" aria-label="查看世界" onClick={()=>changeBounds(null)}><GlobeHemisphereEast/></MenuButton>
   <MenuButton className="map-focus" aria-label="聚焦航线区域" onClick={()=>changeBounds(focusRoute(origin,destination))}><Crosshair/></MenuButton>
  </div>
 </>;
}
