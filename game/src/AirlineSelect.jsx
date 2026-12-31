import {RouteOffline} from './offline/Offline.jsx';
import {entryOrigin} from './EntryTransition.jsx';
import {boardingSource,createBoardingPlayer} from './audio/boarding-announcement.js';
import {DispatchWarning} from './DispatchWarning.jsx';
import {useEffect,useRef,useState} from 'react';
import {ArrowsDownUp,ArrowRight,AirplaneTakeoff,AirplaneLanding,CaretDown,MapPin,MagnifyingGlass,X} from '@phosphor-icons/react';
import {MenuSelect,MenuButton} from './MenuComponents.jsx';
import {RouteMap,focusRoute} from './RouteMap.jsx';
import {readRunwayChoices,saveRunwayChoices,runwayDisplayLength} from './airports/runway-selection.js';
import {AIRPORTS,runwayOptions} from './airports/registry.js';
import {AIRLINE_ROUTES,AIRPORT_MISSIONS,getLevel} from './missions/catalog.js';
import {routeDistance} from './missions/airline.js';
import {groupAirports,restorePlanner,pickPlannerAirport,pickCityAirport,readPlanner,savePlanner,searchAirports} from './airports/airline-planner.js';
import {resolveAircraft} from './aircraft/catalog.js';
import {AIRLINE_AIRCRAFT,airlineLiveries,airlineAppearance,readAirlineAppearance,saveAirlineAppearance,dispatchAvailability,readAirlineAircraft,saveAirlineAircraft} from './missions/aircraft-selection.js';
import {missionRecord} from './missions/progress.js';
import {FleetPreview} from './views/FleetPreview.jsx';
import {t} from './i18n/index.js';

const storage=()=>{try{return globalThis.localStorage;}catch{return null;}};
const routeFor=(a,b)=>AIRLINE_ROUTES.find(r=>r.origin===a&&r.destination===b);

function AirportSearch({airports,slot,city,closeCity,select,availability}){
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false);
 const root=useRef(null),field=useRef(null),list=useRef(null);
 const results=city?city.airports:searchAirports(airports,query);
 const expanded=!!city||open;
 function close(){setOpen(false);closeCity();setQuery('');}
 function choose(id){close();select(id);}
 // Safari may blur the field with no next focus target before an option's
 // click. Only a known outside interaction should dismiss the picker.
 useEffect(()=>{
  if(!expanded)return;
  function outside(e){
   if(!root.current?.contains(e.target))close();
  }
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside,true);
  return ()=>{
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('focusin',outside,true);
  };
 },[expanded,closeCity]);
 useEffect(()=>{
  if(city)list.current?.querySelector('button')?.focus({preventScroll:true});
 },[city?.id]);
 function keys(e){
  if(e.nativeEvent.isComposing)return;
  if(e.key==='Escape'&&expanded){e.preventDefault();e.stopPropagation();close();field.current.focus();return;}
  if(!expanded)return;
  if(e.key==='Enter'&&e.target===field.current&&results.length===1){e.preventDefault();choose(results[0].id);}
  if(!['ArrowDown','ArrowUp'].includes(e.key)||!results.length)return;
  e.preventDefault();
  const buttons=[...list.current.querySelectorAll('button')],i=buttons.indexOf(e.target);
  buttons[i===-1?0:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
 }
 return <div className="airport-search" ref={root} onKeyDown={keys}>
  <div className="search-field"><MagnifyingGlass/>
   <input type="search" ref={field} data-menu-focus placeholder="搜索城市或机场" aria-label="搜索城市或机场" aria-expanded={expanded}
    role="combobox" aria-controls="airport-results" autoComplete="off" value={query}
    onClick={()=>{closeCity();setOpen(true);}} onChange={e=>{closeCity();setOpen(true);setQuery(e.target.value);}}/>
   {expanded&&<MenuButton aria-label="关闭窗口" onClick={close}><X/></MenuButton>}
  </div>
  {expanded&&<div className="airport-results">
   <b>{city&&<>{city.name} · </>}{slot==='origin'?'始发机场':'目的机场'}</b>
   <div role="listbox" id="airport-results" aria-label="城市机场列表" ref={list}>
    {results.map(ap=><MenuButton role="option" aria-selected={false} key={ap.id} data-airport-option={ap.id}
     data-reachable={slot==='destination'&&availability.get(ap.id)?.available} onClick={()=>choose(ap.id)}>
     <strong>{ap.iata}</strong><span>{ap.name}</span><small>{ap.ident}</small>
    </MenuButton>)}
   </div>
   {!results.length&&<p role="status">未找到匹配的机场</p>}
  </div>}
  <div className="search-hint" aria-hidden={expanded}>{slot==='origin'?'选择始发机场 · 点击地图上的城市':<><i/>选择目的机场 · 绿色为可飞目的地</>}</div>
 </div>;
}

function Lighting({scope,night,change,random=false}){
 return <div className="flight-light" role="group" aria-label={scope==='route'?'航班时段':'练习时段'}>
  <span>{random?'时段随机':scope==='route'?'航班时段':'练习时段'}</span>
  {[false,true].map(value=><MenuButton key={String(value)} data-lighting={scope} disabled={random} aria-pressed={!random&&night===value} onClick={()=>change(value)}>{value?'夜间':'日间'}</MenuButton>)}
 </div>;
}

function Practice({airport,runway,selectRunway,model,runways,choose,progress}){
 const [night,setNight]=useState(false);
 const missions=AIRPORT_MISSIONS.filter(m=>m.airportId===airport.id);
 return <details className="practice-entry map-airport-card airport-practice-actions"
  onToggle={e=>{if(e.currentTarget.open)e.currentTarget.scrollIntoView({block:'nearest'});}} data-selected-airport={airport.id}>
  <summary><AirplaneTakeoff/>机场练习 · {airport.iata}<CaretDown/></summary>
  <h3>{airport.name} · {airport.ident}</h3>
  <label>使用跑道<MenuSelect data-practice-runway aria-label="选择练习跑道" value={runway} onChange={e=>selectRunway(airport,e.target.value)}>
   {runwayOptions(airport.id).map(r=><option key={r.id} value={r.id}>{r.id} · {Math.round(runwayDisplayLength(airport,r))} m</option>)}
  </MenuSelect></label>
  {airport.scenery?.fixedNight&&<Lighting scope="practice" night={night} change={setNight}/>}
  {missions.map(m=>{
   const best=missionRecord(progress,m,model),status=dispatchAvailability(m,model,{runways});
   return <div key={m.id}>
    <MenuButton data-level-id={m.id} disabled={!status.available} onClick={()=>choose(m,night)}>
     {m.mode==='takeoff'?<AirplaneTakeoff/>:<AirplaneLanding/>}
     {m.mode==='takeoff'?'起飞练习':'进近着陆练习'}<small>{best?`最高 ${best.bestScore} 分`:m.duration}</small>
    </MenuButton>
    <DispatchWarning status={status}/>
   </div>;
  })}
  {!missions.length&&<small>机场练习尚未开放</small>}
 </details>;
}

export function AirlineSelect({progress,selectedId,restoreModel,initialAircraftModel,onChoose,airports=AIRPORTS,draft}){
 const saved=draft?.current;
 const [planner,setPlanner]=useState(()=>restorePlanner(airports,getLevel(selectedId),restoreModel?{}:saved?.planner??readPlanner(storage())));
 const [runways,setRunways]=useState(()=>saved?.runways??readRunwayChoices(storage()));
 const [appearance,setAppearance]=useState(()=>{
  const model=restoreModel??saved?.appearance.model??readAirlineAircraft(storage(),initialAircraftModel);
  return saved?.appearance.model===model?airlineAppearance(saved.appearance):readAirlineAppearance(storage(),model);
 });
 const {model}=appearance;
 const [slot,setSlot]=useState('origin'),[city,setCity]=useState(null);
 const liveries=airlineLiveries(model),paintIndex=liveries.findIndex(p=>p.id===appearance.livery);
 const find=id=>airports.find(ap=>ap.id===id);
 const a=find(planner.origin),b=find(planner.destination),airport=find(planner.focused);
 const route=routeFor(a.id,b.id),record=route&&missionRecord(progress,route,model);
 const selectedRunway=ap=>runways[ap.id]??ap.runway.id;
 const availability=new Map(airports.map(ap=>[ap.id,dispatchAvailability(routeFor(a.id,ap.id),model,{runways})]));
 const status=availability.get(b.id);
 const cities=groupAirports(airports);
 const [boarding]=useState(()=>createBoardingPlayer());
 const source=status.available?boardingSource(route):null;
 useEffect(()=>{boarding.select(source);},[boarding,source]);
 useEffect(()=>()=>boarding.dispose(),[boarding]);
 useEffect(()=>{
  if(draft)draft.current={planner,runways,appearance};
  savePlanner(storage(),planner);saveAirlineAircraft(storage(),model);
 },[draft,planner,model,runways,appearance]);
 useEffect(()=>{saveAirlineAppearance(storage(),appearance);},[appearance]);
 function change(update){setPlanner(p=>({...p,...update}));}
 function selectRunway(ap,id){
  const next={...runways,[ap.id]:id};
  setRunways(next);saveRunwayChoices(storage(),next);
 }
 function stepModel(direction){
  setAppearance(current=>{
   const index=AIRLINE_AIRCRAFT.findIndex(p=>p.model===current.model);
   const next=AIRLINE_AIRCRAFT[(index+direction+AIRLINE_AIRCRAFT.length)%AIRLINE_AIRCRAFT.length];
   return readAirlineAppearance(null,next.model);
  });
 }
 function nextPaint(){
  if(liveries.length<2)return;
  const livery=liveries[(paintIndex+1)%liveries.length].id;
  setAppearance(resolveAircraft({model,livery}));
 }
 function accept({state,nextSlot}){
  const changed=state.origin!==a.id||state.destination!==b.id;
  const bounds=nextSlot==='origin'?focusRoute(find(state.origin),find(state.destination)):null;
  setPlanner({...state,night:changed?false:planner.night,bounds});
  setSlot(nextSlot);setCity(null);
 }
 function chooseCity(c){
  const choice=pickCityAirport(c,slot,planner);
  if(choice.pickerOpen)setCity(c);
  else accept(choice);
 }
 function choose(mission,night,event,guard=launch=>launch()){
  const flight=mission?.kind==='airline';
  const options={aircraft:appearance,runways,runwayId:selectedRunway(flight?a:airport),timeOfDay:night?'night':'day'};
  if(!dispatchAvailability(mission,model,options).available)return;
  if(flight)options.randomEvents=planner.randomEvents;
  const entry=flight?{origin:entryOrigin(event),boarding}:null;
  guard(()=>onChoose(mission.id,options,entry));
 }
 function endpoint(ap,target){
  const label=target==='origin'?'始发机场':'目的机场';
  return <MenuButton className="flight-stop route-endpoint" data-route-slot={target} aria-pressed={slot===target}
   aria-label={t(label)+' · '+t(ap.name)} title={ap.name} onClick={()=>{setSlot(target);change({focused:ap.id});}}>
   <MapPin/><span>{ap.shortName}</span><strong>{ap.iata}</strong>
  </MenuButton>;
 }
 const briefing=guard=><MenuButton primary className="enter-flight" data-route-id={route?.id} data-selected-model={model} disabled={!status.available||!!city} onClick={event=>choose(route,planner.night,event,guard)}>航班简报<ArrowRight/></MenuButton>;
 return <div className="route-planner airline-select">
  <RouteMap cities={cities} origin={a} destination={b} slot={slot} bounds={planner.bounds} availability={availability}
   chooseCity={chooseCity} changeBounds={bounds=>change({bounds})}/>
  <AirportSearch airports={airports} city={city} closeCity={()=>setCity(null)} select={id=>accept(pickPlannerAirport(planner,slot,id))} slot={slot} availability={availability}/>
  <aside className="route-panel" aria-label="当前航线">
   <div className="route-options">
    <h2>当前航线</h2>
    <div className="flight-stops">
     {endpoint(a,'origin')}{endpoint(b,'destination')}
     <MenuButton className="swap-airports" onClick={()=>accept({state:{...planner,origin:b.id,destination:a.id,focused:b.id},nextSlot:'origin'})} aria-label="交换起点与终点"><ArrowsDownUp/></MenuButton>
    </div>
    {route&&<div className="route-info"><b>{route.flight.number}</b><span>{Math.round(routeDistance(a.id,b.id))} km</span><span>{route.duration}</span>{record&&<span>{`最高 ${record.bestScore} 分`}</span>}</div>}
    <FleetPreview appearance={appearance} paint={liveries[paintIndex]} stepModel={stepModel} nextPaint={nextPaint}/>
    <div className="runway-pair">{[[a,'起飞跑道'],[b,'着陆跑道']].map(([ap,label])=><label key={label}>{label}
     <MenuSelect data-route-runway={ap.id} aria-label={label} value={selectedRunway(ap)} onChange={e=>selectRunway(ap,e.target.value)}>
      {runwayOptions(ap.id).map(r=><option key={r.id} value={r.id}>{r.id}</option>)}
     </MenuSelect>
    </label>)}</div>
    {route&&a.scenery?.fixedNight&&b.scenery?.fixedNight&&<Lighting scope="route" night={planner.night} change={night=>change({night})} random={planner.randomEvents}/>}
    <label className="route-events">随机事件<input data-menu-focus type="checkbox" checked={planner.randomEvents} onChange={e=>change({randomEvents:e.target.checked})}/></label>
    <Practice key={airport.id} airport={airport} runway={selectedRunway(airport)} {...{selectRunway,model,runways,choose,progress}}/>
   </div>
   <DispatchWarning status={status}/>
   {import.meta.env.PROD&&route?<RouteOffline {...{route,runways,appearance}}>
    {briefing}
   </RouteOffline>:briefing()}
  </aside>
 </div>;
}
