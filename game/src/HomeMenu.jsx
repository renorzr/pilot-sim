import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AirplaneTilt,ArrowRight,ChartBar,FilmStrip,GraduationCap,Star} from '@phosphor-icons/react';
import {getLevel} from './missions/catalog.js';
import {bestFlights} from './missions/logbook.js';
import {getLanguage} from './i18n/index.js';
import {siteUrl} from './urls.js';
import {LevelSelect,TrainingCount} from './Levels.jsx';
import {MenuButton,MenuHeader,MenuDialog,Settings} from './MenuComponents.jsx';

const pages=[
 ['training','飞行训练',GraduationCap],['airline','航线执飞',AirplaneTilt],
 ['history','历史重现',FilmStrip],['records','飞行记录',ChartBar]
];

function FlightName({entry}){
 const level=getLevel(entry.id);
 return <>
  {level.origin&&<b>{level.id.toUpperCase().replace('-',' → ')}</b>}
  <span>{level.title}</span><span>{entry.model.toUpperCase()}</span>
 </>;
}

function Logbook({logbook,progress,historyProgress,open}){
 const scores=bestFlights(progress,historyProgress);
 const date=new Intl.DateTimeFormat(getLanguage()==='en'?'en':'zh-CN',{dateStyle:'medium',timeStyle:'short'});
 return <div className="flight-log">
  {!logbook.available&&<p role="status">本地存储不可用，记录仅在本次会话中保留。</p>}
  <h2>最近航班</h2>
  {!logbook.entries.length&&<p>暂无飞行记录</p>}
  {logbook.entries.map((row,i)=><MenuButton key={i} onClick={()=>open(row)}>
   <FlightName entry={row}/>{row.practice&&<small>阶段练习</small>}<time>{date.format(row.at)}</time><ArrowRight/>
  </MenuButton>)}
  <h2>最佳成绩</h2>
  {!scores.length&&<p>完成后记录本机最高分与星级。</p>}
  {scores.map((row,i)=><MenuButton key={i} onClick={()=>open(row)}>
   <FlightName entry={row}/>
   {row.river&&<span>莫斯科河（假设）</span>}
   {row.damageMode&&<span>{row.damageMode==='historical'?'历史损伤':'随机挑战'}</span>}
   {row.mode&&<span>{row.mode==='guided'?'引导':'挑战'}</span>}
   <b>{row.bestScore} / 100 · {row.stars} <Star weight="fill"/></b><ArrowRight/>
  </MenuButton>)}
 </div>;
}

export function HomeMenu({catalogViews,airlineDraft,firstMenu,state,started,progress,historyProgress,logbook,onClose,onChoose,onResume,
 languageSwitch,settings,onHelp,onNavigate,selectionError}){
 const current=getLevel(state.levelId);
 const [page,setPage]=useState(firstMenu?'home':current.stage??'training');
 const [entry,setEntry]=useState(firstMenu||catalogViews.current[current.stage??'training']?null:{id:current.id});
 const [preferences,setPreferences]=useState(false),[pending,setPending]=useState(null);
 const root=useRef(null),previous=useRef(null);
 const home=page==='home',active=started&&!state.result,recent=logbook.entries[0];
 function navigate(next,row=null){
  onNavigate();
  if(home)previous.current=document.activeElement?.dataset.stageId||'start';
  setPage(next);setEntry(row);
 }
 const open=row=>navigate(getLevel(row.id).stage??'training',row);
 const back=()=>navigate('home');
 useLayoutEffect(()=>{
  const target=home&&previous.current?root.current.querySelector(previous.current==='start'?'.home-start':`[data-stage-id="${previous.current}"]`):root.current.querySelector('h1');
  target.focus({preventScroll:true});
 },[page]);
 function choose(id,options){
  if(active||options?.practice)setPending({id,options});
  else onChoose(id,options);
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
  style={{'--sky':`url("${siteUrl('assets/sky.jpg')}")`,'--apron':`url("${siteUrl('assets/brand/apron.webp')}")`}}>
  <MenuHeader onHome={home?null:back} onReturn={firstMenu?null:onClose}
   languageSwitch={languageSwitch} onSettings={()=>setPreferences(true)} {...settings}/>
  {home?<div className="home-menu">
   <div className="home-actions">
    <h1 tabIndex={-1}>准备起飞</h1>
    <MenuButton primary className="home-start" onClick={active?onResume:recent?()=>open(recent):()=>navigate('training')}>
     {active?'继续上次飞行':recent?'查看上次任务':'开始训练'}<ArrowRight/>
    </MenuButton>
    <nav className="stage-tabs home-links" aria-label="飞行阶段">
     {pages.map(([id,title,Icon])=><MenuButton key={id} data-stage-id={id} onClick={()=>navigate(id)}><Icon/>{title}</MenuButton>)}
    </nav>
   </div>
   <MenuButton className="recent-flight" onClick={()=>navigate('records')}>
    <strong>最近航班</strong>{recent?<FlightName entry={recent}/>:<span>{logbook.available?'暂无飞行记录':'本地存储不可用'}</span>}
   </MenuButton>
  </div>:<>
   <h1 id="levels-title" tabIndex={-1}>{pages.find(([id])=>id===page)[1]}
    {page==='training'&&<TrainingCount progress={progress}/>}
   </h1>
   {selectionError&&<p role="alert">{selectionError}</p>}
   {page==='records'?<Logbook {...{logbook,progress,historyProgress,open}}/>:
    <LevelSelect airlineDraft={airlineDraft} key={page} stage={page} progress={progress} historyProgress={historyProgress}
     catalogViews={catalogViews} currentId={entry?.id} initialModel={entry?.model} currentAircraft={state.aircraft} onChoose={choose}/>}
  </>}
  {preferences&&<Settings {...settings} onClose={()=>setPreferences(false)} onHelp={onHelp}/>}
  {pending&&<MenuDialog name="confirm" title={pending.options?.practice?'阶段练习':'切换任务'} onClose={()=>setPending(null)}>
   <h3>{getLevel(pending.id).title}</h3>
   {pending.options?.practice&&<p>{pending.id===state.levelId&&state.checkpoint?'从当前检查点开始练习，不计整关成绩。':'从关卡起点开始练习，不计整关成绩。'}</p>}
   {active&&<p>当前飞行将结束，未完成的进度不会保存。</p>}
   <footer><MenuButton onClick={()=>setPending(null)}>取消</MenuButton>
    <MenuButton primary onClick={()=>{setPending(null);onChoose(pending.id,pending.options);}}>确认</MenuButton></footer>
  </MenuDialog>}
 </section>;
}
