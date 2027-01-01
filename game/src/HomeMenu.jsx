import {HomeOffline} from './offline/Offline.jsx';
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {installation} from './install.js';
import {DownloadSimple,AirplaneLanding,Clock,Path,AirplaneTilt,ArrowRight,ChartBar,FilmStrip,GraduationCap,Star} from '@phosphor-icons/react';
import {getLevel,playableLevel} from './missions/catalog.js';
import {KT} from './sim/constants.js';
import {bestFlights,recentFlight,summarizeFlights} from './missions/logbook.js';
import {airportOf} from './airports/registry.js';
import {getLanguage} from './i18n/index.js';
import {siteUrl} from './urls.js';
import {LevelSelect,TrainingCount} from './Levels.jsx';
import {MenuButton,MenuHeader,MenuDialog,Settings} from './MenuComponents.jsx';

const pages=[
 ['training','飞行训练',GraduationCap],['airline','航线执飞',AirplaneTilt],
 ['history','历史重现',FilmStrip],['records','飞行记录',ChartBar]
];

function InstallAction(){
 const mode=useSyncExternalStore(installation.subscribe,installation.snapshot);
 const [guide,setGuide]=useState(false);
 if(!mode)return null;
 return <>
  <MenuButton className="install-app" onClick={mode==='iphone'?()=>setGuide(true):installation.prompt}
   aria-haspopup={mode==='iphone'?'dialog':undefined}>
   <DownloadSimple/>安装
  </MenuButton>
  {guide&&mode==='iphone'&&<MenuDialog name="install" title="添加到主屏幕" onClose={()=>setGuide(false)}>
   <ol>
    <li>在 Safari 中打开云际，轻点「分享」。</li>
    <li>选择「添加到主屏幕」。</li>
    <li>如果看到「作为网页 App 打开」，请将它打开，再轻点「添加」。</li>
   </ol>
  </MenuDialog>}
 </>;
}

function FlightName({entry}){
 const level=getLevel(entry.id);
 return <>
  {!level.origin&&entry.number&&<b>{entry.number}</b>}
  {level.origin&&<b>{entry.number??level.flight.number} · {level.id.toUpperCase().replace('-',' → ')}</b>}
  {entry.destination&&entry.destination!==entry.planned&&<span>{'实际降落'} · {entry.destination}</span>}
  <span>{level.title}</span><span>{entry.model.toUpperCase()}</span>
 </>;
}

function RecentFlight({logbook}){
 const recent=recentFlight(logbook);
 if(!recent)return <span>{logbook.available?'暂无飞行记录':'本地存储不可用'}</span>;
 const level=getLevel(recent.id);
 const airport=level.stage==='airline'&&!level.origin?airportOf(level.airportId):null;
 return <>
  {!level.origin&&recent.number&&<b>{recent.number}</b>}
  {recent.practice&&<b>阶段练习</b>}
  {level.origin?<><b>{recent.number} · {recent.origin} → {recent.planned}</b>
   <span>{airportOf(level.origin).shortName} · {airportOf(level.destination).shortName}</span>
   {recent.actual&&<span>{'实际降落'} · {recent.actual}</span>}
  </>:airport?<span>{airport.iata} · {airport.shortName} · {level.mode==='takeoff'?'起飞':'进近着陆'}</span>:
   <span>{level.stage==='history'?'历史重现':'飞行训练'} · {level.title}</span>}
  <span>{recent.model.toUpperCase()}</span>
 </>;
}

function duration(seconds){
 if(!seconds)return '—';
 const n=Math.max(1,Math.round(seconds));
 return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':');
}
function distance(meters){
 if(!meters)return '—';
 return meters<1000?Math.max(1,Math.round(meters))+' m':(meters/1000).toFixed(1)+' km';
}

function Coverage({title,items}){
 return <section className="log-coverage">
  <h3>{title}<b>{items.length}</b></h3>
  <div>{items.length?items.map(value=><span key={value}>{value==='training'?'海岸训练机场':value.toUpperCase()}</span>):'—'}</div>
 </section>;
}

function Logbook({logbook,progress,historyProgress,open}){
 const scores=bestFlights(progress,historyProgress);
 const {completed,entries}=logbook;
 const stats=summarizeFlights(completed,scores),{best}=stats;
 const date=new Intl.DateTimeFormat(getLanguage()==='en'?'en':'zh-CN',{dateStyle:'medium',timeStyle:'short'});
 const summary=[
  [AirplaneTilt,'正式完成',completed.length],
  [Clock,'空中时长',duration(stats.seconds),stats.timed],
  [Path,'实飞里程',distance(stats.meters),stats.measured],
 ];
 return <div className="flight-log">
  {!logbook.available&&<p role="status">本地存储不可用，记录仅在本次会话中保留。</p>}
  <div className="log-summary">
   {summary.map(([Icon,title,value,count])=><section key={title}>
    <Icon/><div><span>{title}</span><strong>{value}</strong></div>
    {count!=null&&count!==completed.length&&<small>{count} / {completed.length}</small>}
   </section>)}
  </div>
  <p className="log-note">仅统计本机新完成航班的实际空中航段，不含略过的航程和阶段练习。</p>
  {(scores.length>0||entries.length>0)&&<p className="log-note">旧成绩可补充机场、航线和机型。旧存档缺少完成时间、时长、里程和接地数据，从新航班开始记录。</p>}
  <div className="log-columns">
   <aside>
    <section className="log-panel log-landing">
     <h2><AirplaneLanding/>最佳着陆</h2>
     {best?<><MenuButton disabled={!playableLevel(best.id)} onClick={()=>open(best)}>
      <FlightName entry={best}/><time>{date.format(best.at)}</time><ArrowRight/>
     </MenuButton>
     <div className="log-contact">
      <span>接地下沉率<b>{best.touchdown.descent.toFixed(2)} m/s</b></span>
      <span>中线偏差<b>{best.touchdown.offset.toFixed(1)} m</b></span>
      <span>接地空速<b>{Math.round(best.touchdown.speed*KT)} kt</b></span>
     </div><p>按接地下沉率最低选取，同值时优先中线偏差较小的着陆。</p></>:<p>暂无接地数据。完成一次合格的跑道着陆后显示。</p>}
    </section>
    <section className="log-panel">
     <h2><ChartBar/>本机进度</h2>
     <Coverage title="已飞机场" items={stats.airports}/>
     <Coverage title="已飞航线" items={stats.routes}/>
     <Coverage title="已飞机型" items={stats.models}/>
    </section>
   </aside>
   <div className="log-lists">
    <section className="log-panel log-completed">
     <h2>最近完成<small>{Math.min(completed.length,20)} / {completed.length}</small></h2>
     {!completed.length&&<p>暂无正式完成记录。完成整关后，航班会出现在这里。</p>}
     {completed.slice(0,20).map(row=><MenuButton key={row.session} disabled={!playableLevel(row.id)} onClick={()=>open(row)}>
      <FlightName entry={row}/><b>{row.score} / 100</b>
      <small>{duration(row.seconds)} · {distance(row.meters)}</small><time>{date.format(row.at)}</time><ArrowRight/>
     </MenuButton>)}
    </section>
    <section className="log-panel log-starts">
     <h2>最近启动</h2>
     {!entries.length&&<p>暂无飞行记录</p>}
     {entries.map((row,i)=><MenuButton key={i} disabled={!playableLevel(row.id)} onClick={()=>open(row)}>
      <FlightName entry={row}/><small>{row.practice?'阶段练习':'已启动'}</small>
      {row.actual&&<small>{'实际降落'} · {row.actual}</small>}
      <time>{date.format(row.at)}</time><ArrowRight/>
     </MenuButton>)}
    </section>
    <section className="log-panel log-scores">
     <h2>最佳成绩</h2>
     {!scores.length&&<p>完成后记录本机最高分与星级。</p>}
     {scores.map((row,i)=><MenuButton key={i} disabled={!playableLevel(row.id)} onClick={()=>open(row)}>
      <FlightName entry={row}/>
      {row.river&&<span>莫斯科河（假设）</span>}
      {row.damageMode&&<span>{row.damageMode==='historical'?'历史损伤':'随机挑战'}</span>}
      {row.mode&&<span>{row.mode==='guided'?'引导':'挑战'}</span>}
      <b>{row.bestScore} / 100 · {row.stars} <Star weight="fill"/></b><ArrowRight/>
     </MenuButton>)}
    </section>
   </div>
  </div>
 </div>;
}

export function HomeMenu({catalogViews,airlineDraft,firstMenu,state,started,progress,historyProgress,logbook,onClose,onChoose,onResume,
 languageSwitch,settings,onHelp,onNavigate,selectionError}){
 const current=getLevel(state.levelId);
 const [page,setPage]=useState(firstMenu?'home':current.stage??'training');
 const [entry,setEntry]=useState(firstMenu||catalogViews.current[current.stage??'training']?null:{id:current.id});
 const [preferences,setPreferences]=useState(false),[pending,setPending]=useState(null);
 const root=useRef(null),previous=useRef(null);
 const home=page==='home',active=started&&!state.result;
 function navigate(next,row=null){
  onNavigate();
  if(home)previous.current=document.activeElement?.matches('.recent-flight')?'.recent-flight':
   document.activeElement?.dataset.stageId?`[data-stage-id="${next}"]`:'.home-start';
  setPage(next);setEntry(row);
 }
 function open(row){
  const level=playableLevel(row.id);
  if(level)navigate(level.stage??'training',level.optionalFor?{id:level.optionalFor}:row);
 }
 function back(){
  if(page==='airline'&&airlineDraft.current)airlineDraft.current.step=1;
  navigate('home');
 }
 useLayoutEffect(()=>{
  const target=root.current.querySelector(home&&previous.current||'h1');
  target.focus({preventScroll:true});
 },[page]);
 function choose(id,options,entry){
  if(active||options?.practice)setPending({id,options,entry});
  else onChoose(id,options,entry);
 }
 useEffect(()=>{
  function menuKeys(e){
   if(e.target.matches?.('input[type=search]')||e.defaultPrevented||e.repeat||document.querySelector('dialog[open]'))return;
   if(e.key==='Escape'){
    e.preventDefault();
    if(!firstMenu)onClose();
    else if(!home)back();
   }else if(e.code==='KeyH')onHelp();
  }
  window.addEventListener('keydown',menuKeys);
  return ()=>window.removeEventListener('keydown',menuKeys);
 });
 return <section ref={root} className={'cloud-menu page-'+page}
  style={home?undefined:{'--sky':`url("${siteUrl('assets/sky.jpg')}")`,'--apron':`url("${siteUrl('assets/brand/apron.webp')}")`}}>
  <MenuHeader install={home&&<InstallAction/>} onHome={home?null:back} onReturn={firstMenu?null:onClose}
   languageSwitch={languageSwitch} onSettings={()=>setPreferences(true)} {...settings}/>
  {home?<div className="home-menu">
   <img className="home-scene" alt="" fetchPriority="high" src={siteUrl('assets/brand/home-apron.webp')}/>
   <div className="home-actions">
    <h1 tabIndex={-1}>准备起飞</h1>
    <MenuButton primary className="home-start" onClick={active?onResume:()=>navigate('training')}>
     {active?'继续上次飞行':'开始新任务'}<ArrowRight/>
    </MenuButton>
    <nav className="stage-tabs home-links" aria-label="飞行阶段">
     {pages.map(([id,title,Icon])=><MenuButton key={id} data-stage-id={id} onClick={()=>navigate(id)}><Icon/>{title}</MenuButton>)}
    </nav>
    <HomeOffline active={active}/>
   </div>
   <MenuButton className="recent-flight" onClick={()=>navigate('records')}>
    <strong>最近航班</strong><RecentFlight logbook={logbook}/>
   </MenuButton>
  </div>:<>
   <h1 id="levels-title" tabIndex={-1}>{pages.find(([id])=>id===page)[1]}
    {page==='training'&&<TrainingCount progress={progress}/>}
   </h1>
   {selectionError&&<p role="alert">{selectionError}</p>}
   {page==='records'?<Logbook {...{logbook,progress,historyProgress,open}}/>:
    <LevelSelect onBack={back} airlineDraft={airlineDraft} key={page} stage={page} progress={progress} historyProgress={historyProgress}
     catalogViews={catalogViews} currentId={entry?.id} initialModel={entry?.model} currentAircraft={state.aircraft} onChoose={choose}/>}
  </>}
  {preferences&&<Settings {...settings} onClose={()=>setPreferences(false)} onHelp={onHelp}/>}
  {pending&&<MenuDialog name="confirm" title={pending.options?.practice?'阶段练习':'切换任务'} onClose={()=>setPending(null)}>
   <h3>{getLevel(pending.id).title}</h3>
   {pending.options?.practice&&<p>{pending.id===state.levelId&&state.checkpoint?'从当前检查点开始练习，不计整关成绩。':'从关卡起点开始练习，不计整关成绩。'}</p>}
   {active&&<p>当前飞行将结束，未完成的进度不会保存。</p>}
   <footer><MenuButton onClick={()=>setPending(null)}>取消</MenuButton>
    <MenuButton primary onClick={()=>{setPending(null);onChoose(pending.id,pending.options,pending.entry);}}>确认</MenuButton></footer>
  </MenuDialog>}
 </section>;
}
