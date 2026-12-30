import {Debrief} from './history/ci605/Story.jsx';
import {RolloutReport} from './history/ci605/RolloutReport.jsx';
import {entryOrigin} from './EntryTransition.jsx';
import {preload} from 'react-dom';
import {UralResult} from './history/ural178/Panel.jsx';
import {crossingRestrictionDetail} from './missions/airline-navigation.js';
import {t} from './i18n/index.js';
import {FlightReport,ReportRoute,ReportScore} from './FlightReport.jsx';
import {flightReport} from './missions/flight-report.js';
import {GameIcon} from './BrandMark.jsx';
import {TacaResult} from './history/taca110/Panel.jsx';
import {Cx780Result} from './history/cx780/Panel.jsx';
import {cx780MediaReady} from './history/cx780/media.js';
import {Af447Result} from './history/af447/Panel.jsx';
import {af447MediaReady} from './history/af447/media.js';
import {SichuanResult}from'./history/sichuan/Panel.jsx';
import {sichuanMediaReady}from'./history/sichuan/media.js';
import {Qf32Result}from'./history/qf32/Panel.jsx';
import {qf32MediaReady}from'./history/qf32/media.js';
import {AIRPORTS} from './airports/registry.js';
import {eventNames} from './missions/airline-events.js';
import {MenuButton} from './MenuComponents.jsx';
import {bestFlights} from './missions/logbook.js';
import {AirlineSelect} from './AirlineSelect.jsx';
import {useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,CheckCircle,Star} from '@phosphor-icons/react';
import {OPTIONAL_CHALLENGES,TRAINING_MISSIONS,HISTORICAL_MISSIONS,flightLevel,playableLevel,nextLevel} from './missions/catalog.js';
import {recommendedLevel,trainingCompleted} from './missions/progress.js';
import {aircraftSelectionAvailable} from './missions/aircraft-selection.js';
import {radioAltitude,KT} from './flight.js';
import {siteUrl} from './urls.js';
import {HistoryResult} from './history/HistoryResult.jsx';
import {historicalMediaReady} from './history/media.js';
import {catalogSelection,trainingStages,trainingOrder,trainingSelection,historyCategories,historyCovers,trainingCovers,entryBrand} from './missions/menu-catalog.js';

function HistoricalRecords({level,progress}){
 const modes=[];
 function add(key,label){
  modes.push({key:`${level.id}:${key}:${level.revision}`,label});
 }
 if(level.kind==='cx780'||level.id==='history-ci605'||level.scenario==='kai-tak')add('challenge','历史关卡');
 else for(const [mode,label] of [['guided','引导'],['challenge','挑战']]){
  if(['qf32','sichuan'].includes(level.kind)){
   add('historical:'+mode,[t('历史损伤'),' · ',t(label)]);
   add('random:'+mode,[t('随机挑战'),' · ',t(label)]);
  }else{
   add(mode,label);
   if(level.scenario==='ural178')add('river:'+mode,[t('莫斯科河（假设）'),' · ',t(label)]);
  }
 }
 return <section className="historical-records">
  <h3>模式与成绩</h3>
  {modes.map(({key,label})=><div key={key}><span>{label}</span>
   <b>{progress.records[key]?`${progress.records[key].bestScore} 分`:'未完成'}</b></div>)}
  {['historical','qf32','sichuan'].includes(level.kind)&&<small>末进近练习 · 不计成绩</small>}
  {level.scenario==='taca110'&&<small>草堤、堤坡与假设水上迫降可单独练习。</small>}
 </section>;
}
function Scene({level}){
 const covers=level.stage==='history'?historyCovers:trainingCovers;
 if(level.ci605Story)return <span className="mission-scene ci-cover">
  <img alt="" src={siteUrl('assets/brand/'+covers[level.id]+'.webp')}/>
  <img alt="" src={siteUrl('assets/brand/'+covers['history-ci605']+'.webp')}/>
 </span>;
 return <img className="mission-scene" alt="" src={siteUrl('assets/brand/'+covers[level.id]+'.webp')}/>;
}
const number=l=>String(l.order).padStart(2,'0');
const readiness={
 historical:()=>historicalMediaReady('zh')&&historicalMediaReady('en'),af447:af447MediaReady,
 qf32:qf32MediaReady,sichuan:sichuanMediaReady,cx780:cx780MediaReady
};

export function TrainingCount({progress}){
 const done=trainingCompleted(progress);
 return <span className="training-count" aria-label={`${done} / ${TRAINING_MISSIONS.length} 已完成`}><b>{done}</b> / {TRAINING_MISSIONS.length}</span>;
}

export function LevelSelect({catalogViews,airlineDraft,stage,progress,historyProgress,currentId,currentAircraft,initialModel,onChoose}){
 if(stage==='airline')return <div className="planner level-select">
  <AirlineSelect draft={airlineDraft} progress={progress} selectedId={currentId} restoreModel={initialModel}
   initialAircraftModel={aircraftSelectionAvailable(playableLevel(currentId))?currentAircraft?.model:undefined} onChoose={onChoose}/>
  <details className="map-attribution"><summary>Natural Earth · 地图来源</summary><p>© OpenStreetMap contributors / ODbL · OurAirports · Mapzen / USGS · Natural Earth · {AIRPORTS.map((ap,i)=><span key={ap.id}>{i>0?' · ':''}<a href={siteUrl(ap.data.manifestPath?ap.data.manifestPath.replace('manifest.json','airport.json'):`assets/maps/${ap.id}-source.json`)} target="_blank" rel="noreferrer">{ap.shortName}</a></span>)}</p></details>
 </div>;
 return <Catalog {...{catalogViews,stage,progress,historyProgress,currentId,onChoose}}/>;
}

function centerX(element){
 const rect=element.getBoundingClientRect();
 return rect.left+rect.width/2;
}
function centerTile(list,tile,smooth=true){
 const left=list.scrollLeft+centerX(tile)-centerX(list);
 const animate=smooth&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 list.scrollTo({left,behavior:animate?'smooth':'instant'});
}

function LevelStrip({ids,stages,selected,onSelect,children}){
 const grid=useRef(null),target=useRef(null);
 const drag=useRef(null),timer=useRef(null),touching=useRef(false);
 function choose(id,focus=false){
  const list=grid.current,tile=list.children[ids.indexOf(id)];
  clearTimeout(timer.current);
  target.current=tile;
  onSelect(id);
  if(focus||list.contains(document.activeElement))tile.focus({preventScroll:true});
  centerTile(list,tile);
  if(Math.abs(centerX(tile)-centerX(list))<=1)target.current=null;
 }
 useLayoutEffect(()=>{
  const list=grid.current;
  const active=()=>list.querySelector('[aria-pressed=true]');
  function restore(){
   clearTimeout(timer.current);
   target.current=null;
   centerTile(list,active(),false);
  }
  restore();
  const resize=new ResizeObserver(restore);
  resize.observe(list);
  function move(e){
   if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]'))return;
   if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
   e.preventDefault();
   const current=active();
   const next=e.key==='ArrowLeft'?current.previousElementSibling:current.nextElementSibling;
   choose((next??current).dataset.levelId,true);
  }
  window.addEventListener('keydown',move);
  return ()=>{
   clearTimeout(timer.current);
   resize.disconnect();
   window.removeEventListener('keydown',move);
  };
 },[ids,onSelect]);

 // Let native scrolling (including touch momentum) finish before changing
 // the details. A new smooth jump can cancel a previous one mid-strip.
 function settle(){
  clearTimeout(timer.current);
  const list=grid.current;
  if(!list||drag.current?.moved||touching.current)return;
  const middle=centerX(list);
  let nearest,offset=Infinity;
  for(const tile of list.children){
   const distance=Math.abs(centerX(tile)-middle);
   if(distance<offset){nearest=tile;offset=distance;}
  }
  if(offset>1||nearest.getAttribute('aria-pressed')!=='true')choose(nearest.dataset.levelId);
 }
 function afterScroll(){
  clearTimeout(timer.current);
  // Slow frames during a long jump must not select an intermediate tile.
  if(target.current){
   if(Math.abs(centerX(target.current)-centerX(grid.current))<=1)target.current=null;
   return;
  }
  timer.current=setTimeout(settle,130);
 }
 function endTouch(){
  touching.current=false;
  afterScroll();
 }
 function interrupt(){
  if(target.current){
   const list=grid.current;
   list.scrollTo({left:list.scrollLeft,behavior:'instant'});
   target.current=null;
   afterScroll();
  }
 }
 function startDrag(e){
  interrupt();
  if(e.pointerType!=='mouse'||e.button!==0)return;
  const list=e.currentTarget;
  drag.current={x:e.clientX,left:list.scrollLeft};
  e.target.setPointerCapture(e.pointerId);
 }
 function dragMove(e){
  const start=drag.current;
  if(!start||e.pointerType!=='mouse')return;
  const delta=e.clientX-start.x;
  if(!start.moved&&Math.abs(delta)<5)return;
  if(!start.moved){
   // Capture on the strip before release so a drag never clicks a card.
   e.currentTarget.setPointerCapture(e.pointerId);
   start.moved=true;
  }
  e.currentTarget.scrollLeft=start.left-delta;
 }
 function endDrag(){
  if(!drag.current)return;
  const {moved}=drag.current;
  drag.current=null;
  if(moved)settle();
 }
 return <>
  {stages&&<nav className="category-list" aria-label="训练阶段">
   {stages.map(([name,ids])=><MenuButton key={name} aria-pressed={ids.includes(selected)}
    onClick={()=>choose(ids[0])}>{name}</MenuButton>)}
  </nav>}
  <div className="level-grid training-strip" ref={grid} onScroll={afterScroll} onWheel={interrupt}
   onTouchStart={()=>{touching.current=true;}} onTouchEnd={endTouch} onTouchCancel={endTouch}
   onPointerDown={startDrag} onPointerMove={dragMove} onPointerUp={endDrag}
   onPointerCancel={()=>{drag.current=null;afterScroll();}} onDragStart={e=>e.preventDefault()}>
   {children(choose)}
  </div>
 </>;
}

function Catalog({catalogViews,stage,progress,historyProgress,currentId,onChoose}){
 const history=stage==='history';
 const recommended=recommendedLevel(progress);
 const levels=history?HISTORICAL_MISSIONS:TRAINING_MISSIONS;
 const records=history?bestFlights({levels:{}},historyProgress):[];
 function bestFor(l){
  if(!history)return progress.levels[l.id];
  return records.filter(r=>r.id===l.id).sort((a,b)=>b.bestScore-a.bestScore)[0];
 }
 const [saved]=useState(()=>catalogViews.current[stage]);
 const [{category,selected},setView]=useState(()=>history?
  catalogSelection(levels,historyCategories,recommended,saved,currentId):
  {selected:trainingSelection(recommended,saved,currentId)});
 const select=useCallback(selected=>setView(view=>({...view,selected})),[]);
 const filtered=useMemo(()=>history?levels.filter(historyCategories[category][1]):levels,[history,levels,category]);
 const ids=useMemo(()=>history?filtered.map(l=>l.id):trainingOrder,[history,filtered]);
 const level=filtered.find(l=>l.id===selected),record=bestFor(level),ready=readiness[level.kind]?.()??true;
 const brand=entryBrand(level);
 if(brand)preload(brand.src,{as:'image'});
 const detail=useRef(null);
 // Save while the full menu is laid out. Removing the page title during
 // navigation can expand both panes and clamp scrollTop before unmount.
 function savePosition(){
  catalogViews.current[stage]={category,selected,detail:detail.current.scrollTop};
 }
 useLayoutEffect(()=>{detail.current.scrollTop=0;},[selected]);
 useLayoutEffect(()=>{
  if(currentId||!saved||selected!==saved.selected||category!==saved.category)return;
  detail.current.scrollTop=saved.detail;
 },[]);
 useLayoutEffect(savePosition,[category,selected]);
 useLayoutEffect(()=>{
  if(!history)catalogViews.current.saveTrainingSelection(selected);
 },[catalogViews,history,selected]);
 function filter(category){
  setView(catalogSelection(levels,historyCategories,recommended,{category,selected}));
 }
 function tiles(choose){
  return filtered.map(l=>{
   const best=bestFor(l);
   return <MenuButton key={l.id} data-level-id={l.id} data-aircraft-model={l.aircraftModel}
    className={`level-tile ${l.id===selected?'selected':''} ${best?'completed':''}`}
    aria-pressed={l.id===selected} tabIndex={l.id===selected?0:-1} onClick={()=>choose(l.id)}>
    <Scene level={l}/>
    {!best&&l.id===recommended?.id&&<span className="tile-recommended">推荐</span>}
    <span className="tile-label">
     {history?<span className="event-title"><time dateTime={l.eventDate}>{l.eventDate}</time><strong>{l.title}</strong></span>:
      <><b>{number(l)}</b><strong>{l.title}</strong></>}
     {best&&<span className="tile-stars" aria-label={`${best.stars} 星`}>{Array.from({length:best.stars},(_,i)=><Star key={i} weight="fill"/>)}</span>}
    </span>
   </MenuButton>;
  });
 }
 return <div className="level-select catalog">
  <div className="catalog-left">
   {history&&<nav className="category-list" aria-label="事件分类">
    {historyCategories.map(([name],i)=><MenuButton key={name} aria-pressed={category===i} onClick={()=>filter(i)}>{name}</MenuButton>)}
   </nav>}
   <LevelStrip key={category} ids={ids} stages={history?null:trainingStages} selected={selected} onSelect={select}>{tiles}</LevelStrip>
  </div>
  <aside className="level-detail">
   <div className="detail-scroll" ref={detail} onScroll={savePosition} tabIndex={0}>
    {history&&<div className="event-date"><time dateTime={level.eventDate}>{level.eventDate}</time>
     <span>{level.category==='历史改编'?'历史改编':'事件重现'}</span></div>}
    <h2>{!history&&number(level)+'　'}{level.title}</h2>
    <p className="mission-meta">{level.aircraftModel.toUpperCase()}{level.flight&&<span>{level.flight.number}</span>}<span>{`难度 ${level.difficulty} / 3`}</span><span>{level.duration}</span>
     {!record&&level.id===recommended?.id&&<small>推荐下一关</small>}</p>
    {history&&<><p>{level.focus}</p><p>{level.goal}</p><HistoricalRecords level={level} progress={historyProgress}/></>}
    <ul>{level.objectives.map(o=><li key={o}><CheckCircle/>{o}</li>)}</ul>
    {OPTIONAL_CHALLENGES.filter(c=>c.optionalFor===level.id).map(c=><section className="challenge-entry" key={c.id}>
     <MenuButton className="optional-challenge" onClick={()=>onChoose(c.id)}>可选挑战 · {c.title}<ArrowRight/></MenuButton>
     <MenuButton onClick={()=>onChoose(c.id,{practice:true})}>挑战练习</MenuButton>
     <p>挑战独立计分{bestFor(c)&&<> · {bestFor(c).bestScore} / 100 · {'★'.repeat(bestFor(c).stars)}</>}</p>
    </section>)}
    {record&&<p>{`本机最高 ${record.bestScore} 分 · ${record.stars} 星`}</p>}
   </div>
   {!ready&&<small role="status">机组语音资源未准备完整，暂不可进入。</small>}
   <footer>
    <MenuButton primary className="enter-level" disabled={!ready} onClick={event=>onChoose(level.id,{},{origin:entryOrigin(event)})}>{history?'进入简报':'开始训练'}<ArrowRight/></MenuButton>
    {!history&&<MenuButton className="practice" onClick={()=>onChoose(level.id,{practice:true})}>阶段练习</MenuButton>}
   </footer>
  </aside>
 </div>;
}
export function LevelResult({state:s,onRetry,onRestart,onNext,onMenu,onClose,onPractice,cx780Caption,prelude}){
 if(s.taca110)return <TacaResult {...{state:s,onRetry,onRestart,onMenu,onClose}}/>;
 if(s.ural178)return <UralResult state={s} onRetry={onRetry} onRestart={onRestart} onClose={onClose}/>;
 if(s.cx780)return <Cx780Result caption={cx780Caption} state={s} onRestart={onRestart} onRetry={onRetry} onMenu={onMenu} onClose={onClose}/>;
 if(s.af447)return <Af447Result state={s} onRestart={onRestart} onMenu={onMenu} onClose={onClose}/>;
 if(s.sichuan)return <SichuanResult state={s} onRestart={onRestart} onRetry={onRetry} onMenu={onMenu} onClose={onClose}/>;
 if(s.qf32)return <Qf32Result state={s} onRestart={onRestart} onRetry={onRetry} onMenu={onMenu} onClose={onClose}/>;
 if(s.historical)return <HistoryResult state={s} onRestart={onRestart} onPractice={onPractice} onMenu={onMenu} onClose={onClose}/>;
 const level=flightLevel(s),r=s.result;
 if(s.ci605?.story&&r.report)return <FlightReport success={r.success} outcome={r.outcome} onClose={onClose} identity="CAL 605 · B-165">
  {s.mission.practice&&<p className="report-practice">阶段练习 · 不计整关成绩</p>}
  <h1 id="result-title">{r.title}　{r.score} / 100</h1>
  <p className="card-description">{r.detail}</p>
  <Debrief state={s}/>
  <RolloutReport timeline={s.ci605.timeline}/>
  <div className="report-stub">
   <div className="report-actions">
    <MenuButton className="view-replay" onClick={onClose}>查看回放</MenuButton>
    <MenuButton className="back-to-levels" onClick={onMenu}>返回关卡选择</MenuButton>
    <MenuButton primary className="primary-button restart-level" onClick={onRestart}>{s.mission.practice?'重新练习':'重试整关'}</MenuButton>
   </div>
  </div>
 </FlightReport>;
 const {number:flightNumber,route,score,stars,cleared,metrics,hasContact,gates}=flightReport(s);
 const next=cleared&&nextLevel(s.levelId,aircraftSelectionAvailable(level)?s.aircraft?.model:undefined,{runways:s.runways});
 const identity=[flightNumber,s.aircraft?.model.toUpperCase()].filter(Boolean).join(' · ');
 if(s.mission.reject){
  const m=s.mission;
  if(m.responseTime!==null)metrics.push(['响应时间',(m.responseTime-m.triggerTime).toFixed(1),'s']);
  metrics.push(['最大中线偏差',m.reject.maxOffset.toFixed(1),'m']);
  if(m.reject.stop)metrics.push(['剩余跑道',Math.round(m.reject.stop.remaining),'m']);
 }else if(s.levelId==='taxi'){
  metrics.push(['地速',(s.airData.groundSpeed*KT).toFixed(1),'kt'],['跟车距离',Math.round(s.mission.following),'m']);
 }else if(!hasContact){
  metrics.push(['当前高度',Math.round(radioAltitude(s)),'ft'],['空速',Math.round(s.speed*KT),'kt']);
 }
 return <FlightReport success={r.success} onClose={onClose} identity={identity}>
  {route?<ReportRoute route={route}/>:<p className="report-mission"><GameIcon/>{level.title}</p>}
  {s.mission.practice&&<p className="report-practice">阶段练习 · 不计整关成绩</p>}
  {score!==null&&<ReportScore score={score} stars={stars}/>}
  <h1 id="result-title">{r.title}</h1>
  <p className="card-description">{r.restrictionMissed?crossingRestrictionDetail(r.restrictionMissed,t):r.detail}</p>
  {!cleared&&hasContact&&gates?.length>0&&<p className="card-description">稳定检查点 <b>{gates.filter(g=>g.passed).length} / {gates.length}</b></p>}
  {s.airline?.eventPlan?.events.filter(e=>e.firedAt!=null).sort((a,b)=>a.firedAt-b.firedAt).map(e=>
   <p className="card-description" key={e.id}>
    {e.level&&<span>L{e.level} · </span>}<span>{e.phase==='takeoff'?'起飞':'进近'}</span> · <span>{eventNames[e.type]}</span> · <span>{e.acknowledgedAt!=null?'已确认':'未确认'}</span> · <span>{e.status==='passed'?'影响已结束':e.status==='manual'?'已接管推力':e.status==='restored'?'已恢复':'持续生效'}</span>
   </p>)}
  {!!s.result.penalties?.taxiSpeed&&<p className="card-description">{`滑行超速扣 ${s.result.penalties.taxiSpeed} 分 · 已计入总分`}</p>}

  {s.ci605&&<RolloutReport timeline={s.ci605.timeline}/>}
  <div className="report-stub">
   {metrics.length>0&&<dl className="report-metrics">
    {metrics.map(([label,value,unit])=><div key={label}><dt>{label}</dt><dd>{value} <small>{unit}</small></dd></div>)}
   </dl>}
   <div className="report-actions">
    <MenuButton className="view-replay" onClick={onClose}>{prelude?'收起结算':'查看回放'}</MenuButton>
    <MenuButton className="restart-level" onClick={onRestart}>{cleared?'再飞一次':'重试整关'}</MenuButton>
    {cleared?<MenuButton primary className={next?'primary-button next-level':'primary-button back-to-levels'}
     title={next?.title} onClick={next?onNext:onMenu}>{next?route?'下一航班':'下一关':'返回关卡选择'}<ArrowRight/></MenuButton>
     :<MenuButton primary className="primary-button" onClick={onRetry}>重试本阶段</MenuButton>}
   </div>
   {!cleared&&<MenuButton className="back-to-levels" onClick={onMenu}>返回关卡选择</MenuButton>}
  </div>
 </FlightReport>;
}
