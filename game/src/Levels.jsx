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
import {useLayoutEffect,useRef,useState} from 'react';
import {ArrowRight,CheckCircle,Star} from '@phosphor-icons/react';
import {TRAINING_MISSIONS,HISTORICAL_MISSIONS,flightLevel,getLevel,nextLevel} from './missions/catalog.js';
import {recommendedLevel} from './missions/progress.js';
import {aircraftSelectionAvailable} from './missions/aircraft-selection.js';
import {radioAltitude,KT} from './flight.js';
import {siteUrl} from './urls.js';
import {HistoryResult} from './history/HistoryResult.jsx';
import {historicalMediaReady} from './history/media.js';
function HistoricalRecords({level,progress}){const modes=level.kind==='cx780'?[{key:`${level.id}:challenge:${level.revision}`,label:'历史关卡'}]:['qf32','sichuan'].includes(level.kind)?['historical','random'].flatMap(d=>['guided','challenge'].map(mode=>({key:`${level.id}:${d}:${mode}:${level.revision}`,label:(d==='historical'?'历史损伤':'随机挑战')+' · '+(mode==='guided'?'引导':'挑战')}))):['guided','challenge'].map(mode=>({key:`${level.id}:${mode}:${level.revision}`,label:mode==='guided'?'引导':'挑战'}));if(level.id==='history-ural178')modes.push(...modes.map(({key,label})=>({key:key.replace(level.id,level.id+':river'),label:t(label)+' · '+t('莫斯科河（假设）')})));return <div className="historical-records">{modes.map(({key,label})=><span key={key}>{label}<b>{progress.records[key]?`${progress.records[key].bestScore} 分`:'未完成'}</b></span>)}</div>;}
const categories=[
 ['全部',()=>true],['基础操纵',l=>l.category==='操纵基础'],['起飞训练',l=>l.mode==='takeoff'],
 ['进近着陆',l=>l.mode==='landing'&&l.kind!=='dual-glide'],['特殊天气',l=>['crosswind','low-visibility','windshear'].includes(l.kind)],
 ['应急处置',l=>['系统异常','综合异常','应急挑战'].includes(l.category)||l.kind==='engine-out']
];
const art={
 takeoff:'takeoff','short-landing':'coast','ils-approach':'final',goaround:'climb',circuit:'clouds',
 crosswind:'rain','low-visibility':'final','athr-failure':'coast','ils-loss':'clouds','flap-jam':'final',
 'engine-out':'climb',windshear:'rain','dual-glide':'glide','a380-takeoff':'heavy','a380-landing':'heavy-final','a380-engine-out':'heavy'
};
function Scene({level}){
 return <img className="mission-scene" alt="" src={siteUrl('assets/brand/'+(art[level.id]||'clouds')+'.webp')}/>;
}
const number=l=>String(l.order).padStart(2,'0');
const readiness={
 historical:()=>historicalMediaReady('zh')&&historicalMediaReady('en'),af447:af447MediaReady,
 qf32:qf32MediaReady,sichuan:sichuanMediaReady,cx780:cx780MediaReady
};

export function TrainingCount({progress}){
 const done=TRAINING_MISSIONS.filter(l=>progress.levels[l.id]).length;
 return <span className="training-count" aria-label={`${done} / ${TRAINING_MISSIONS.length} 已完成`}><b>{done}</b> / {TRAINING_MISSIONS.length}</span>;
}

export function LevelSelect({stage,progress,historyProgress,currentId,currentAircraft,initialModel,onChoose}){
 if(stage==='airline')return <div className="planner level-select">
  <AirlineSelect progress={progress} selectedId={currentId} restoreModel={initialModel}
   initialAircraftModel={aircraftSelectionAvailable(getLevel(currentId))?currentAircraft?.model:undefined} onChoose={onChoose}/>
  <p className="map-attribution">© OpenStreetMap contributors / ODbL · OurAirports · Mapzen / USGS · Natural Earth · {AIRPORTS.map((ap,i)=><span key={ap.id}>{i>0?' · ':''}<a href={siteUrl(ap.data.manifestPath?ap.data.manifestPath.replace('manifest.json','airport.json'):`assets/maps/${ap.id}-source.json`)} target="_blank" rel="noreferrer">{ap.shortName}</a></span>)}</p>
 </div>;
 return <Catalog {...{stage,progress,historyProgress,currentId,onChoose}}/>;
}

function Catalog({stage,progress,historyProgress,currentId,onChoose}){
 const history=stage==='history';
 const recommended=recommendedLevel(progress);
 const levels=history?HISTORICAL_MISSIONS:TRAINING_MISSIONS;
 const records=history?bestFlights({levels:{}},historyProgress):[];
 function bestFor(l){
  if(!history)return progress.levels[l.id];
  return records.filter(r=>r.id===l.id).sort((a,b)=>b.bestScore-a.bestScore)[0];
 }
 const [category,setCategory]=useState(0);
 const [selected,setSelected]=useState(currentId||(history?levels[0]:recommended).id);
 const filtered=levels.filter(categories[category][1]);
 const level=getLevel(selected),record=bestFor(level),ready=readiness[level.kind]?.()??true;
 const grid=useRef(null),detail=useRef(null);
 useLayoutEffect(()=>{
  grid.current.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
 },[category]);
 useLayoutEffect(()=>{detail.current.scrollTop=0;},[selected]);
 function filter(i){
  setCategory(i);
  const matches=categories[i][1];
  if(!matches(level))setSelected((matches(recommended)?recommended:levels.find(matches)).id);
 }
 return <div className="level-select catalog">
  <div className="catalog-left">
   {!history&&<nav className="category-list" aria-label="训练分类">
    {categories.map(([name],i)=><MenuButton key={name} aria-pressed={category===i} onClick={()=>filter(i)}>{name}</MenuButton>)}
   </nav>}
   <div className="level-grid" ref={grid}>
    {filtered.map(l=>{
     const best=bestFor(l);
     return <MenuButton key={l.id} data-level-id={l.id} data-aircraft-model={l.aircraftModel}
      className={`level-tile ${l.id===selected?'selected':''} ${best?'completed':''}`}
      aria-pressed={l.id===selected} onClick={()=>setSelected(l.id)}>
      {!history&&<Scene level={l}/>}
      <span className="tile-label"><b>{number(l)}</b><strong>{l.title}</strong>
       {best&&<span className="tile-stars" aria-label={`${best.stars} 星`}>{Array.from({length:best.stars},(_,i)=><Star key={i} weight="fill"/>)}</span>}
      </span>
      {history&&<span>{l.focus}</span>}
     </MenuButton>;
    })}
   </div>
  </div>
  <aside className="level-detail">
   <div className="detail-scroll" ref={detail} tabIndex={0}>
    {!history&&<Scene level={level}/>}
    <h2>{number(level)}　{level.title}</h2>
    <p className="mission-meta">{level.aircraftModel.toUpperCase()}　·　{level.duration}
     {level.id===recommended.id&&<small>推荐下一关</small>}</p>
    {history&&<><p>{level.goal}</p><HistoricalRecords level={level} progress={historyProgress}/></>}
    <ul>{level.objectives.map(o=><li key={o}><CheckCircle/>{o}</li>)}</ul>
    {record&&<p>{`本机最高 ${record.bestScore} 分 · ${record.stars} 星`}</p>}
   </div>
   {!ready&&<small role="status">机组语音资源未准备完整，暂不可进入。</small>}
   <footer>
    <MenuButton primary className="enter-level" disabled={!ready} onClick={()=>onChoose(level.id)}>{history?'进入简报':'开始训练'}<ArrowRight/></MenuButton>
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
 const {route,score,stars,cleared,metrics,hasContact,gates}=flightReport(s);
 const next=cleared&&nextLevel(s.levelId,aircraftSelectionAvailable(level)?s.aircraft?.model:undefined,{runways:s.runways});
 const identity=[route?.number,s.aircraft?.model.toUpperCase()].filter(Boolean).join(' · ');
 if(!hasContact){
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
