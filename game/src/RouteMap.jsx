import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Airplane,GlobeHemisphereEast,Minus,Plus,Crosshair} from '@phosphor-icons/react';
import {MenuButton} from './MenuComponents.jsx';
import {t} from './i18n/index.js';
import {longitudeNear,greatCircle,mapLandRings,mapRouteSegments,routeMapBounds,placeMapLabels,mapMarkerRadii} from './airports/map-projection.js';
import land from './airports/data/world-land.json' with {type:'json'};

export const focusRoute=(a,b)=>routeMapBounds(greatCircle(a.data.airport,b.data.airport),true);
// Put the world seam in the Atlantic, away from the selectable cities.
const world={...routeMapBounds([],false),west:-30,east:330};
const coordinates=ap=>ap.data.airport;
const path=(points,project)=>points.map(([lon,lat],i)=>{
 const {x,y}=project(lon,lat);
 return (i?'L':'M')+x.toFixed(2)+','+y.toFixed(2);
}).join(' ');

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
 const point=(lon,lat)=>({x:width/2+(lon-cx)*scale,y:height/2-(lat-cy)*scale});
 const project=({longitude,latitude})=>point(longitudeNear(longitude,cx),latitude);
 // Keep land in geographic units. Resizing and zooming need only change
 // the transform, and the cut stays opposite the current meridian.
 const coast=useMemo(()=>mapLandRings(land.rings,cx-180,cx+180).map(r=>'M'+r.join('L')+'Z').join(''),[cx]);
 const arc=greatCircle(coordinates(origin),coordinates(destination));
 const routePath=mapRouteSegments(arc,cx).map(segment=>path(segment,point)).join(' ');
 const leg=i=>point(longitudeNear(arc[i][0],cx),arc[i][1]);
 const middle=Math.floor(arc.length/2),plane=leg(middle),next=leg(middle+1);
 const heading=Math.atan2(next.y-plane.y,next.x-plane.x)*180/Math.PI;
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
    {!selecting&&<g pointerEvents="none">
     <path d={routePath} fill="none" stroke="white" strokeWidth={compact?5:8}/>
     <path d={routePath} fill="none" stroke="#0063fa" strokeWidth={compact?2.5:4}/>
     {bounds&&<g transform={`translate(${plane.x} ${plane.y}) rotate(${heading+90}) scale(${compact?.72:1})`}>
      <Airplane x="-20" y="-20" size={40} weight="fill" color="#0063fa" stroke="white" strokeWidth="12"/>
     </g>}
    </g>}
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
