import {RouteOffline} from './offline/Offline.jsx';
import {entryOrigin} from './EntryTransition.jsx';
import {boardingSource,createBoardingPlayer} from './audio/boarding-announcement.js';
import {DispatchWarning} from './DispatchWarning.jsx';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowsDownUp,ArrowRight,AirplaneTakeoff,AirplaneLanding,CaretDown,MagnifyingGlass,X} from '@phosphor-icons/react';
import {MenuSelect,MenuButton} from './MenuComponents.jsx';
import {RouteMap,focusRoute} from './RouteMap.jsx';
import {readRunwayChoices,saveRunwayChoices,runwayDisplayLength} from './airports/runway-selection.js';
import {AIRPORTS,runwayOptions} from './airports/registry.js';
import {AIRLINE_ROUTES,AIRPORT_MISSIONS,getLevel} from './missions/catalog.js';
import {routeDistance} from './missions/airline.js';
import {groupAirports,restorePlanner,pickPlannerAirport,pickCityAirport,readPlanner,savePlanner,searchAirports} from './airports/airline-planner.js';
import {resolveAircraft} from './aircraft/catalog.js';
import {airlineLiveries,readAirlineAppearance,dispatchAvailability,readAirlineAircraft,saveAirlineAircraft} from './missions/aircraft-selection.js';
import {missionRecord} from './missions/progress.js';
import {FleetPreview} from './views/FleetPreview.jsx';
import {routeAircraft,routeFleet,selectModel,adjacentModel,nightAvailable,prepareDispatch,resolveDispatch,randomSettings} from './missions/airline-dispatch.js';
import {siteUrl} from './urls.js';
import {t} from './i18n/index.js';

const storage=()=>{try{return globalThis.localStorage;}catch{return null;}};
const routeFor=(a,b)=>AIRLINE_ROUTES.find(r=>r.origin===a&&r.destination===b);

function AirportSearch({airports,picker,close,search,select,availability}){
 const {slot,list}=picker;
 const {city,query}=list??{};
 const root=useRef(null),field=useRef(null),options=useRef(null);
 const expanded=!!list;
 const results=city?city.airports:searchAirports(airports,query);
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
 },[expanded,close]);
 useLayoutEffect(()=>{
  // Map and endpoint buttons open the list directly. Typing keeps the field focused.
  if(list&&query===undefined)options.current?.querySelector('button')?.focus({preventScroll:true});
 },[list,query]);
 function keys(e){
  if(e.nativeEvent.isComposing)return;
  if(e.key==='Escape'&&expanded){e.preventDefault();e.stopPropagation();close();field.current.focus();return;}
  if(!expanded)return;
  if(e.key==='Enter'&&e.target===field.current&&results.length===1){e.preventDefault();select(results[0].id);}
  if(!['ArrowDown','ArrowUp'].includes(e.key)||!results.length)return;
  e.preventDefault();
  const buttons=[...options.current.querySelectorAll('button')],i=buttons.indexOf(e.target);
  buttons[i===-1?0:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
 }
 return <div className="airport-search" ref={root} onKeyDown={keys}>
  <div className="search-field"><MagnifyingGlass/>
   <input type="search" ref={field} data-menu-focus placeholder="搜索城市或机场" aria-label="搜索城市或机场" aria-expanded={expanded}
    role="combobox" aria-controls="airport-results" autoComplete="off" value={query??''}
    onClick={()=>search(query??'')} onChange={e=>search(e.target.value)}/>
   {expanded&&<MenuButton aria-label="关闭窗口" onClick={close}><X/></MenuButton>}
  </div>
  {/* Keep focus on the popup, not the scrollable wizard, when a tap lands
      on its padding or the browser doesn't focus the pressed button. */}
  {expanded&&<div className="airport-results" tabIndex={-1} key={city?.id??slot}>
   <b>{city&&<>{city.name} · </>}{slot==='origin'?'始发机场':'目的机场'}</b>
   <div role="listbox" id="airport-results" aria-label="城市机场列表" ref={options}>
    {results.map(ap=><MenuButton role="option" aria-selected={false} key={ap.id} data-airport-option={ap.id}
     data-reachable={slot==='destination'&&availability.get(ap.id)?.available} onClick={()=>select(ap.id)}>
     <strong>{ap.iata}</strong><span>{ap.name}</span><small>{ap.ident}</small>
    </MenuButton>)}
   </div>
   {!results.length&&<p role="status">未找到匹配的机场</p>}
  </div>}
  <div className="search-hint" aria-hidden={expanded}>{slot==='origin'?'选择始发机场 · 点击地图上的城市':<><i/>选择目的机场 · 绿色为可飞目的地</>}</div>
 </div>;
}

function Lighting({night,change}){
 return <div className="flight-light" role="group" aria-label="练习时段">
  <span>练习时段</span>
  {[false,true].map(value=><MenuButton key={String(value)} data-lighting="practice" aria-pressed={night===value} onClick={()=>change(value)}>{value?'夜间':'日间'}</MenuButton>)}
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
  {airport.scenery?.fixedNight&&<Lighting night={night} change={setNight}/>}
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

function MapAttribution(){
 return (
  <details className="map-attribution"><summary>Natural Earth · 地图来源</summary><p>© OpenStreetMap contributors / ODbL · OurAirports · Mapzen / USGS · Natural Earth · {AIRPORTS.map((ap,i)=><span key={ap.id}>{i>0?' · ':''}<a href={siteUrl(ap.data.manifestPath?ap.data.manifestPath.replace('manifest.json','airport.json'):`assets/maps/${ap.id}-source.json`)} target="_blank" rel="noreferrer">{ap.shortName}</a></span>)}</p></details>
 );
}

function FlightSettings({route,a,b,aircraft,settings,change,offline}){
 function field(key,label,values,airport){
  return <label>
   <span>{label}{airport&&<small>{airport.iata}</small>}</span>
   <MenuSelect data-route-runway={airport?.id} data-setting={key} aria-label={label}
    value={settings[key]} onChange={e=>change({[key]:e.target.value})}>
    <option value="random">随机</option>
    {values.map(([id,name])=><option key={id} value={id}>{name}</option>)}
   </MenuSelect><CaretDown/>
  </label>;
 }
 return <div className="flight-settings">
  <section><h3>跑道</h3>
   <div className="wizard-card">
    {field('origin','起飞跑道',aircraft.origin.map(id=>[id,id]),a)}
    {field('destination','着陆跑道',aircraft.destination.map(id=>[id,id]),b)}
   </div>
  </section>
  <section><h3>飞行条件</h3>
   <div className="wizard-card">
    {field('time','航班时段',nightAvailable(route)?[['day','日间'],['night','夜间']]:[['day','日间']])}
    {field('events','飞行事件',[['off','关闭']])}
   </div>
  </section>
  <p>进入简报时确定随机设置，返回修改时保留未变更的结果。</p>
  <div className="settings-tools">{offline}
   <MenuButton className="reset-random" onClick={()=>change(randomSettings)}>恢复全部随机</MenuButton>
  </div>
 </div>;
}

export function AirlineSelect({progress,selectedId,restoreModel,initialAircraftModel,onChoose,onBack,airports=AIRPORTS,draft}){
 const saved=restoreModel?null:draft?.current;
 const [planner,setPlanner]=useState(()=>restorePlanner(airports,getLevel(selectedId),restoreModel?{}:saved?.planner??readPlanner(storage())));
 const [runways,setRunways]=useState(()=>saved?.runways??readRunwayChoices(storage()));
 const [appearance,setAppearance]=useState(()=>saved?.appearance??readAirlineAppearance(null,restoreModel??readAirlineAircraft(storage(),initialAircraftModel)));
 const [step,setStep]=useState(saved?.step??1),[dispatch,setDispatch]=useState(saved?.dispatch);
 const [picker,setPicker]=useState({slot:'origin'});
 const {slot,list}=picker;
 const closePicker=useCallback(()=>setPicker(({slot})=>({slot})),[]);
 const body=useRef(null);
 const {model}=appearance;
 const find=id=>airports.find(ap=>ap.id===id);
 const a=find(planner.origin),b=find(planner.destination),airport=find(planner.focused);
 const route=routeFor(a.id,b.id),record=route&&missionRecord(progress,route,model);
 const fleet=useMemo(()=>routeFleet(route),[route]);
 const aircraft=fleet.find(p=>p.model===model);
 const availability=useMemo(()=>new Map(airports.map(ap=>[ap.id,routeAircraft(routeFor(a.id,ap.id),model)])),[a,airports,model]);
 const cities=useMemo(()=>groupAirports(airports),[airports]);
 const [boarding]=useState(()=>createBoardingPlayer());
 const source=step===3?boardingSource(route):null;
 useEffect(()=>{boarding.select(source);},[boarding,source]);
 useEffect(()=>()=>boarding.dispose(),[boarding]);
 useLayoutEffect(()=>{
  if(draft)draft.current={step,planner,runways,appearance,dispatch};
 },[draft,step,planner,runways,appearance,dispatch]);
 useEffect(()=>{savePlanner(storage(),planner);},[planner]);
 useEffect(()=>{saveAirlineAircraft(storage(),model);},[model]);
 useLayoutEffect(()=>{
  body.current.scrollTop=0;
  body.current.focus({preventScroll:true});
 },[step]);
 function selectRunway(ap,id){
  const next={...runways,[ap.id]:id};
  setRunways(next);saveRunwayChoices(storage(),next);
 }
 function practice(mission,night){
  const options={aircraft:appearance,runways,runwayId:runways[airport.id]??airport.runway.id,timeOfDay:night?'night':'day'};
  if(dispatchAvailability(mission,model,options).available)onChoose(mission.id,options);
 }
 function nextPaint(){
  const liveries=airlineLiveries(model);
  if(liveries.length<2)return;
  const index=liveries.findIndex(p=>p.id===appearance.livery);
  setAppearance(resolveAircraft({model,livery:liveries[(index+1)%liveries.length].id}));
 }
 function accept({state,nextSlot}){
  const bounds=nextSlot==='origin'?focusRoute(find(state.origin),find(state.destination)):null;
  setPlanner({...state,bounds});
  setPicker({slot:nextSlot});
 }
 function openPicker(target,choices={}){
  body.current.scrollTop=0;
  setPicker({slot:target,list:choices});
 }
 function chooseCity(c){
  const choice=pickCityAirport(c,slot,planner);
  if(choice.pickerOpen)openPicker(slot,{city:c});
  else accept(choice);
 }
 function endpoint(ap,target){
  const label=target==='origin'?'始发机场':'目的机场';
  return <MenuButton className="flight-stop route-endpoint" data-route-slot={target} aria-pressed={slot===target}
   aria-label={t(label)+' · '+t(ap.name)} aria-expanded={slot===target&&!!list}
   aria-controls="airport-results" onClick={()=>openPicker(target)}>
   <span>{target==='origin'?'始发':'到达'}</span><strong>{ap.iata}</strong><span>{ap.shortName}</span><CaretDown/>
  </MenuButton>;
 }
 function navigate(next){
  if(next===0)return onBack();
  if(next===2)setAppearance(selectModel(appearance,fleet));
  if(next===3)setDispatch(prepareDispatch(route,aircraft,dispatch));
  setPicker({slot:'origin'});setStep(next);
 }
 function launch(event,guard){
  const origin=entryOrigin(event);
  guard(()=>{
   const result=resolveDispatch(route,dispatch);
   const {runways,timePlan,randomEvents,eventSeed}=result;
   const options={aircraft:appearance,runways,timeOfDay:timePlan.departure,timePlan,randomEvents,eventSeed};
   if(!dispatchAvailability(route,model,options).available)return;
   setDispatch(result);
   onChoose(route.id,options,{origin,boarding});
  });
 }
 function content(guard=fn=>fn(),offline){
  return <>
   <div ref={body} tabIndex={-1} className="wizard-body" key={step}>
    {step===1?<div className="route-page">
     <AirportSearch {...{airports,picker,availability}} close={closePicker} search={query=>openPicker(slot,{query})}
      select={id=>accept(pickPlannerAirport(planner,slot,id))}/>
     <div className="route-chart">
      <RouteMap cities={cities} origin={a} destination={b} slot={slot} bounds={planner.bounds} availability={availability}
       chooseCity={chooseCity} changeBounds={bounds=>setPlanner({...planner,bounds})}/>
      <MapAttribution/>
     </div>
     <aside className="route-options" aria-label="当前航线">
      <div className="wizard-card">
       {endpoint(a,'origin')}{endpoint(b,'destination')}
      </div>
      {route&&<div className="route-info"><b>{route.flight.number}</b><span>{Math.round(routeDistance(a.id,b.id))} km</span><span>{route.duration}</span>{record&&<span>{`最高 ${record.bestScore} 分`}</span>}</div>}
      <MenuButton className="swap-airports" onClick={()=>accept({state:{...planner,origin:b.id,destination:a.id,focused:b.id},nextSlot:'origin'})} aria-label="交换起点与终点"><ArrowsDownUp/>交换起降机场</MenuButton>
      <Practice key={airport.id} airport={airport} runway={runways[airport.id]??airport.runway.id} {...{selectRunway,model,runways,progress}} choose={practice}/>
      {!fleet.some(p=>p.available)&&<DispatchWarning status={aircraft}/>}
     </aside>
    </div>:<div className={step===2?'fleet-page':'settings-page'}>
     <header><h2>{step===2?'选择机型':'飞行设置'}</h2>
      <p>{step===2&&<span>{a.shortName} </span>}{a.iata} → {b.iata}{step===2?<span> {b.shortName}</span>:' · '+model.toUpperCase()}</p>
     </header>
     {step===2?<>
      <FleetPreview appearance={appearance} stepModel={direction=>setAppearance(adjacentModel(appearance,fleet,direction))} nextPaint={nextPaint}/>
      <div className="fleet-list" role="group" aria-label="选择机型">
       {fleet.map(item=><MenuButton key={item.model} data-fleet-model={item.model} disabled={!item.available}
        aria-pressed={model===item.model} onClick={()=>setAppearance(selectModel(appearance,fleet,item.model))}>
        {item.model.toUpperCase()}{!item.available&&<small>{item.iata} · {item.reason}</small>}
       </MenuButton>)}
      </div>
     </>:<FlightSettings {...{route,a,b,aircraft,offline}} settings={dispatch.settings}
      change={changes=>setDispatch(prepareDispatch(route,aircraft,dispatch,changes))}/>}
    </div>}
   </div>
   <footer className="wizard-footer">
    <MenuButton className="wizard-back" onClick={()=>navigate(step-1)}>{step===1?'返回菜单':'上一步'}</MenuButton>
    <MenuButton primary className={step===3?'enter-flight':'wizard-next'} data-route-id={route?.id} data-selected-model={model}
     disabled={!!list?.city||!fleet.some(p=>p.available)} onClick={event=>step===3?launch(event,guard):navigate(step+1)}>
     {['选择机型','飞行设置','航班简报'][step-1]}<ArrowRight/>
    </MenuButton>
   </footer>
  </>;
 }
 return <div className="route-planner airline-select" data-step={step} onKeyDown={e=>{
  if(e.key==='Escape'&&step>1){e.preventDefault();navigate(step-1);}
 }}>
  <nav className="wizard-steps" aria-label="航线执飞">
   {['航线','机型','设置'].map((label,i)=><MenuButton key={label} disabled={i+1>=step} aria-current={i+1===step?'step':undefined}
    onClick={()=>navigate(i+1)}><b>{i+1<step?'✓':i+1}</b>{label}</MenuButton>)}
  </nav>
  {step===3&&import.meta.env.PROD?<RouteOffline route={route} runways={dispatch.runways} appearance={appearance}>{content}</RouteOffline>:content()}
 </div>;
}
