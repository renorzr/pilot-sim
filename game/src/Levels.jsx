import {UralResult} from './history/ural178/Panel.jsx';
import {crossingRestrictionDetail} from './missions/airline-navigation.js';
import {getLanguage,t} from './i18n/index.js';
import {GameIcon,AirlineMark} from './BrandMark.jsx';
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
import {AirlineSelect} from './AirlineSelect.jsx';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,ArrowCounterClockwise,CheckCircle,Star,X,Play} from '@phosphor-icons/react';
import {TRAINING_MISSIONS,AIRPORT_MISSIONS,AIRLINE_ROUTES,HISTORICAL_MISSIONS,flightLevel,getLevel,nextLevel,starsFor} from './missions/catalog.js';
import {recommendedLevel} from './missions/progress.js';
import {aircraftSelectionAvailable} from './missions/aircraft-selection.js';
import {radioAltitude,KT} from './flight.js';
import {siteUrl} from './urls.js';
import {HistoryResult} from './history/HistoryResult.jsx';
import {historicalMediaReady} from './history/media.js';
function HistoricalRecords({level,progress}){const modes=level.kind==='cx780'?[{key:`${level.id}:challenge:${level.revision}`,label:'历史关卡'}]:['qf32','sichuan'].includes(level.kind)?['historical','random'].flatMap(d=>['guided','challenge'].map(mode=>({key:`${level.id}:${d}:${mode}:${level.revision}`,label:(d==='historical'?'历史损伤':'随机挑战')+' · '+(mode==='guided'?'引导':'挑战')}))):['guided','challenge'].map(mode=>({key:`${level.id}:${mode}:${level.revision}`,label:mode==='guided'?'引导':'挑战'}));if(level.id==='history-ural178')modes.push(...modes.map(({key,label})=>({key:key.replace(level.id,level.id+':river'),label:t(label)+' · '+t('莫斯科河（假设）')})));return <div className="historical-records">{modes.map(({key,label})=><span key={key}>{label}<b>{progress.records[key]?`${progress.records[key].bestScore} 分`:'未完成'}</b></span>)}</div>;}
export function LevelSelect({firstMenu,languageSwitch,progress,historyProgress={records:{}},currentId,currentAircraft,onChoose,onClose}){
 const recommended=recommendedLevel(progress),[selected,setSelected]=useState(currentId||recommended.id),title=useRef(null),panel=useRef(null);
 const [stage,setStage]=useState(getLevel(currentId)?.stage||'training');
 const levels=stage==='history'?HISTORICAL_MISSIONS:stage==='airline'?AIRLINE_ROUTES:TRAINING_MISSIONS,level=getLevel(selected)||recommended,count=levels.filter(l=>progress.levels[l.id]).length;
 const us1549Ready=historicalMediaReady('zh')&&historicalMediaReady('en');
 const historyReady=us1549Ready||af447MediaReady()||qf32MediaReady()||sichuanMediaReady()||cx780MediaReady();
 const historicalBest=l=>{const keys=['qf32','sichuan'].includes(l.kind)?['historical','random'].flatMap(d=>['guided','challenge'].map(mode=>`${l.id}:${d}:${mode}:${l.revision}`)):['guided','challenge'].map(mode=>`${l.id}:${mode}:${l.revision}`);if(l.id==='history-ural178')keys.push(...keys.map(key=>key.replace(l.id,l.id+':river')));const records=keys.map(key=>historyProgress.records[key]).filter(Boolean);if(!records.length)return null;const best=records.reduce((a,b)=>a.bestScore>b.bestScore?a:b);return{...best,stars:starsFor(best.bestScore)};};
 const bestFor=l=>l.stage==='history'?historicalBest(l):progress.levels[l.id];
 const record=bestFor(level);
 const stages=[{id:'training',name:'飞行训练',english:'FLIGHT TRAINING'},{id:'airline',name:'航线执飞',english:'AIRLINE OPERATIONS'},{id:'history',name:'历史重现',english:historyReady?'HISTORICAL EVENTS':'COMING SOON'}];
 const chooseStage=id=>{setStage(id);setSelected(id==='history'?HISTORICAL_MISSIONS[0].id:id==='airline'?AIRLINE_ROUTES[0].id:recommended.id);};
 const selectLevel=id=>{setSelected(id);if(window.matchMedia('(max-width:600px) and (orientation:portrait)').matches)requestAnimationFrame(()=>panel.current?.querySelector('.level-detail')?.scrollIntoView({block:'nearest',behavior:'smooth'}));};
 useEffect(()=>{title.current?.focus();panel.current?.querySelector(`[data-level-id="${selected}"]`)?.scrollIntoView({block:'nearest'});},[]);
 const trapFocus=e=>{if(e.key!=='Tab')return;const items=[...panel.current.querySelectorAll('button:not(:disabled):not([tabindex="-1"]),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]')],first=items[0],last=items.at(-1);if(!items.length){e.preventDefault();title.current?.focus();return;}if(e.shiftKey&&(document.activeElement===first||document.activeElement===title.current)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}};
 return <div className="level-select-backdrop"><section className="level-select" ref={panel} onKeyDown={trapFocus} role="dialog" aria-modal="true" aria-labelledby="levels-title">
  <header className="levels-header">{stage!=='airline'&&<GameIcon/>}
   <div className="level-heading"><div className="game-name">云际{firstMenu&&stage==='training'&&<small>越过云际。BEYOND THE CLOUDS.</small>}</div><h1 id="levels-title" ref={title} tabIndex={-1}>{stages.find(s=>s.id===stage).name}{stage==='training'&&<span>{count} / {levels.length} 已完成</span>}</h1><p>{stage==='training'?'按推荐顺序练习，也可以直接挑战任意一关。':stage==='airline'?'选择城市安排航班，或进入机场练习':'回到关键时刻，面对真实航班中的抉择。'}</p></div>
   {stage==='airline'&&<AirlineMark dark/>}
   {languageSwitch}
   <button data-menu-focus className="icon-button" aria-label="关闭关卡选择" onClick={onClose}><X/></button></header>
  <div className="stage-tabs" role="tablist" aria-label="飞行阶段">{stages.map((s,i)=><button data-menu-focus key={s.id} role="tab" aria-selected={stage===s.id} data-stage-id={s.id} className={stage===s.id?'selected':''} onClick={()=>chooseStage(s.id)}><span>{String(i+1).padStart(2,'0')} · {s.name}</span><small>{s.english}</small></button>)}</div>
  {stage==='history'&&!historyReady&&!import.meta.env.DEV?<div className="history-coming-soon" role="tabpanel"><span>COMING SOON</span><h2>历史重现</h2><p>体验关键时刻的判断、机组协作与应急处置。</p><p>历史事件阶段正在规划，暂未开放。</p><button data-menu-focus className="text-button" onClick={()=>chooseStage('airline')}>选择真实机场航线</button></div>:stage==='airline'?<AirlineSelect progress={progress} selectedId={selected} initialAircraftModel={aircraftSelectionAvailable(getLevel(currentId))?currentAircraft?.model:undefined} onChoose={onChoose}/>:<>
  <div className="levels-body"><div className="level-grid" role="group" aria-label="从简单到困难的关卡">
   {levels.map(l=>{const best=bestFor(l);return <button data-menu-focus key={l.id} data-level-id={l.id} className={`level-tile ${l.id===level.id?'selected':''} ${best?'completed':''}`} aria-pressed={l.id===level.id} onClick={()=>selectLevel(l.id)}>
    <span className="level-tile-top"><span className="level-number">{String(l.order).padStart(2,'0')}</span>{stage==='training'&&<span className="level-aircraft" aria-label={`机型 ${l.aircraftModel.toUpperCase()}`} data-aircraft-model={l.aircraftModel}>{l.aircraftModel.toUpperCase()}</span>}<span>{l.category}</span><span className="difficulty" aria-label={`难度 ${l.difficulty} / 3`}>{[1,2,3].map(n=><i key={n} className={n<=l.difficulty?'filled':''}/>)}</span></span>
    <strong>{l.title}</strong><span className="level-focus">{l.focus}</span><span className="level-tile-bottom"><span>{l.duration}</span><span className={best?'record':''}>{best?<><Star weight="fill"/>{best.stars} · {best.bestScore} 分</>:l.id===recommended.id?'推荐下一关':'未完成'}<ArrowRight/></span></span>
   </button>;})}
  </div><aside className="level-detail"><p className="eyebrow">{level.id===recommended.id?'推荐下一关':`关卡 ${String(level.order).padStart(2,'0')}`} / {level.category}</p><h2>{level.title}</h2><p className="level-goal">{level.goal}</p>{stage==='history'&&<HistoricalRecords level={level} progress={historyProgress}/>}<ol>{level.objectives.map(o=><li key={o}><CheckCircle/>{o}</li>)}</ol><div className="level-detail-bottom"><p>{record?`本机最高 ${record.bestScore} 分 · ${record.stars} 星`:'完成后记录本机最高分与星级。'}</p>{level.kind==='af447'&&!af447MediaReady()&&<small role="status">机组语音资源未准备完整，暂不可进入。</small>}<button data-menu-focus className="primary-button enter-level" disabled={level.kind==='historical'&&!us1549Ready||level.kind==='af447'&&!af447MediaReady()||level.kind==='qf32'&&!qf32MediaReady()||level.kind==='sichuan'&&!sichuanMediaReady()||level.kind==='cx780'&&!cx780MediaReady()} onClick={()=>onChoose(level.id)}><Play weight="fill"/>进入简报<ArrowRight/></button></div></aside></div>
  <footer className="levels-footer"><span>所有关卡均可体验 · 阶段重试适合练习，整关完成后记录成绩</span><span>进度保存在当前浏览器</span></footer>

  </>}
 {stage==='airline'&&<p className="map-attribution">© OpenStreetMap contributors / ODbL · OurAirports · Mapzen / USGS · Natural Earth · {AIRPORTS.map((ap,i)=><span key={ap.id}>{i>0?' · ':''}<a href={siteUrl(ap.data.manifestPath?ap.data.manifestPath.replace('manifest.json','airport.json'):`assets/maps/${ap.id}-source.json`)} target="_blank" rel="noreferrer">{ap.shortName}</a></span>)}</p>}
 </section></div>;
}
export function LevelResult({state:s,onRetry,onRestart,onNext,onMenu,onClose,onPractice,cx780Caption}){
 if(s.taca110)return <TacaResult {...{state:s,onRetry,onRestart,onMenu,onClose}}/>;
 if(s.ural178)return <UralResult state={s} onRetry={onRetry} onRestart={onRestart} onClose={onClose}/>;
 if(s.cx780)return <Cx780Result caption={cx780Caption} state={s} onRestart={onRestart} onRetry={onRetry} onMenu={onMenu} onClose={onClose}/>;
 if(s.af447)return <Af447Result state={s} onRestart={onRestart} onMenu={onMenu} onClose={onClose}/>;
 if(s.sichuan)return <SichuanResult state={s} onRestart={onRestart} onRetry={onRetry} onMenu={onMenu} onClose={onClose}/>;
 if(s.qf32)return <Qf32Result state={s} onRestart={onRestart} onRetry={onRetry} onMenu={onMenu} onClose={onClose}/>;
 if(s.historical)return <HistoryResult state={s} onRestart={onRestart} onPractice={onPractice} onMenu={onMenu} onClose={onClose}/>;
 const level=flightLevel(s),next=nextLevel(s.levelId,aircraftSelectionAvailable(getLevel(s.levelId))?s.aircraft?.model:undefined,{runways:s.runways}),cleared=s.result.levelCleared&&!s.mission?.practice;
 return <section className={`flight-card result-card level-result ${s.result.success?'success':''}`} role="dialog" aria-modal="false" aria-labelledby="result-title">
  <button className="icon-button close-result" onClick={onClose} aria-label="收起结算窗口"><X/></button>
  <p className="eyebrow"><GameIcon/>{cleared?<CheckCircle weight="fill"/>:<ArrowCounterClockwise/>}{cleared?`关卡 ${level.order} 已完成`:s.mission.practice?'阶段练习 · 不计整关成绩':'复盘与练习'}</p>
  {aircraftSelectionAvailable(level)&&<p className="result-aircraft">{s.airline?.flight&&s.airline.flight.number+" · "}{s.aircraft.model.toUpperCase()}</p>}<h1 id="result-title">{s.result.title}{s.result.success&&!s.result.disposition&&<span className="score">{s.result.score}<small>分</small></span>}</h1>
  {cleared&&<div className="result-stars" aria-label={`${starsFor(s.result.score)} 星`}>{[1,2,3].map(n=><Star key={n} weight={n<=starsFor(s.result.score)?'fill':'regular'}/>)}</div>}
  <p className="card-description">{s.result.restrictionMissed?crossingRestrictionDetail(s.result.restrictionMissed,t):s.result.detail}</p>
  {s.airline?.eventPlan?.events.filter(e=>e.firedAt!=null).sort((a,b)=>a.firedAt-b.firedAt).map(e=>
   <p className="card-description" key={e.id}>
    {e.level&&<span>L{e.level} · </span>}<span>{e.phase==='takeoff'?'起飞':'进近'}</span> · <span>{eventNames[e.type]}</span> · <span>{e.acknowledgedAt!=null?'已确认':'未确认'}</span> · <span>{e.status==='passed'?'影响已结束':e.status==='manual'?'已接管推力':e.status==='restored'?'已恢复':'持续生效'}</span>
   </p>)}
  {!!s.result.penalties?.taxiSpeed&&<p className="card-description">{`滑行超速扣 ${s.result.penalties.taxiSpeed} 分 · 已计入总分`}</p>}
  {s.touchdown?<div className="result-metrics"><span>接地下降率<b>{Math.round(s.touchdown.descent*196.85)} ft/min</b></span><span>中心线偏差<b>{s.touchdown.offset.toFixed(1)} m</b></span><span>稳定检查点<b>{s.gates.filter(g=>g.passed).length} / {s.gates.length}</b></span></div>:<div className="result-metrics"><span>当前高度<b>{Math.round(radioAltitude(s))} ft</b></span><span>空速<b>{Math.round(s.speed*KT)} kt</b></span><span>{getLanguage()==='en'?'Mission':'关卡'}<b>{String(level.order).padStart(2,'0')} / {level.kind==='airline'?AIRLINE_ROUTES.length:level.stage==='airline'?AIRPORT_MISSIONS.length:TRAINING_MISSIONS.length}</b></span></div>}
  <div className="card-actions">{cleared?<button className="primary-button next-level" onClick={next?onNext:onMenu}>{next?`下一关 · ${next.title}`:'返回关卡选择'}<ArrowRight/></button>:<button className="primary-button" onClick={onRetry}><ArrowCounterClockwise/>重试本阶段</button>}<button className="text-button restart-level" onClick={onRestart}>重试整关</button></div>
  {(!cleared||!!next)&&<button className="text-button back-to-levels" onClick={onMenu}>返回关卡选择</button>}
 </section>;
}
