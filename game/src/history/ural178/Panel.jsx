import {FireStatus} from '../FireStatus.jsx';
import {t} from '../../i18n/index.js';
import {commandUral,height} from './runtime.js';
import {setLever,toggleGear,KT} from '../../flight.js';
import {X} from '@phosphor-icons/react';

export function UralBriefing({state:s,onReset}){
 return <>
  <div className="briefing-config">{['guided','challenge'].map(mode=><button key={mode} className={s.ural178.mode===mode?'selected':''} data-ural={mode} onClick={()=>onReset(null,false,{ural178:{mode,fromStand:s.ural178.fromStand}})}>{mode==='guided'?'引导':'挑战'}</button>)}</div>
  {s.mission.layoutId==='uubw/2019-v3'&&<div className="briefing-config">
   {[false,true].map(fromStand=><button key={String(fromStand)} data-ural={fromStand?'stand':'runway'} className={!!s.ural178.fromStand===fromStand?'selected':''}
    onClick={()=>onReset(null,false,{ural178:{mode:s.ural178.mode,fromStand}})}>{t(fromStand?'机位推出与机组滑行':'跑道起飞准备')}</button>)}
  </div>}
  <p className="card-description">{t('机组辅助只操作侧杆，可随时手飞接管。减推力起飞，166 kt 抬轮，鸟击后约 5 秒选 TOGA。左前玉米田在里程 8.58–10.15 km。约 120 ft 收轮，越过公路收慢车。直飞或提前收轮为假设。通话为配音改编。')}</p>
  {s.mission.layoutId==='uubw/2019-v3'&&<p className="card-description">{t('莫斯科河（假设）')} · {t('鸟击后 5 秒选 TOGA、右转并收轮，5.5 km 收慢车。')}</p>}
 </>
}
export function UralPanel({state:s,onAction,onRetry}){
 const u=s.ural178,h=Math.round(height(s)*3.281);
 const button=(id,label,fn,selected)=><button data-ural={id} aria-pressed={selected} onClick={()=>onAction(fn)}>{label}</button>;
 if(u.stage==='push'||u.stage==='taxi'){
  const push=u.stage==='push',id=push?'skipPush':'skipTaxi';
  return <aside className="procedure-panel ural-panel" data-stage={u.stage}>
   <b>U6 178 · {push?'PUSHBACK':'TAXI'} · CREW</b>
   <div className="ural-actions">{button(id,t(push?'跳过推出':'跳过滑行'),f=>commandUral(f,id),false)}</div>
  </aside>;
 }
 const hint=!u.strikeAt?t('减推力起飞，166 kt 抬轮'):
  !u.choice?t('鸟击 +5 s 选 TOGA，选择迫降地'):
  u.choice==='river'?t('鸟击后 5 秒选 TOGA、右转并收轮，5.5 km 收慢车。'):
  s.gear?t('避开林带，下降至 120 ft 收轮'):t('8.45 km 收慢车，保持小坡度');
 return <aside className="procedure-panel ural-panel" data-stage={u.stage}>
  <div className="procedure-heading"><b>U6 178 · {u.stage.toUpperCase()}</b><span>{u.alternate?t('假设'):t('史实情境')}</span></div>
  <div>{(-s.z/1000).toFixed(2)} km · {Math.max(0,h)} ft · {Math.round(s.speed*KT)} kt</div>
  <div>ENG 1 / 2　{s.engines.map(e=>Math.round(e.thrustN/1000)).join(' / ')} kN</div>
  <FireStatus state={s}/>
  {s.water?<div>{t('水面滑行')} · {Math.round(s.water.waterSpeed*KT)} kt · {t('损伤')} {Math.round(s.water.damage*100)}%</div>:s.landed?<div>{u.stage==='stopped'?t('停稳观察'):t('接地滑行')}</div>:<>
   <div>{u.strikeAt?`BIRD STRIKE +${Math.floor(s.time-u.strikeAt)} s`:'RWY 12'} · {u.assist?'CREW':'MAN'}</div>
   {u.mode==='guided'&&<p>{hint}</p>}
   <div className="ural-actions">{!u.strikeAt?<>
    {button('flex',t('减推力起飞'),f=>setLever(f,.75),s.throttle===.75)}
    {button('rotate',t('抬轮 166 kt'),f=>commandUral(f,'rotate'),u.assist)}
   </>:<>
    {button('corn',t('左转玉米田'),f=>commandUral(f,'corn'),u.choice==='corn')}
    {button('straight',t('直飞 · 假设'),f=>commandUral(f,'straight'),u.choice==='straight')}
    {s.mission.layoutId==='uubw/2019-v3'&&button('river',t('莫斯科河（假设）'),f=>commandUral(f,'river'),u.choice==='river')}
    {button('toga','TOGA · T',f=>setLever(f,1),s.throttle===1)}
    {button('idle','IDLE · Z',f=>setLever(f,0),s.throttle===0)}
    {button('gear',s.gear?'GEAR ↑ · G':'GEAR ↓ · G',toggleGear)}
   </>}<button onClick={onRetry}>{t('阶段重试')}</button></div>
  </>}
 </aside>;
}
export function UralResult({state:s,onRetry,onRestart,onClose}){
 const r=s.result,td=s.offField?.touchdown;
 const reason={fire:t('火势失控，撤离受阻'),'water-impact':t('接水冲击过大'),bank:t('撞击河岸'),unstable:t('未能稳定漂浮'),hard:t('接地冲击过大'),obstacle:t('撞击障碍物'),excursion:t('越界或入水'),runway:t('未能安全离场'),outside:t('未在场景内迫降'),structural:t('结构损伤')};
 return <section className="flight-card result-card level-result history-result" role="dialog">
  <button className="icon-button close-help" onClick={onClose}><X/></button>
  <p className="eyebrow">U6 178 · {r.alternate?t('假设结局'):t('史实情境')} · {s.mission.practice?t('练习'):s.ural178.mode.toUpperCase()}</p>
  <h2>{r.outcome==='river-afloat'?t('莫斯科河迫降 · 233 人获救'):r.success?t('233 人撤离'):reason[r.outcome]??r.title} · {r.score}</h2>
  <FireStatus state={s}/>
  <p>{t('史实中全员生还，有人员受伤。分数仅评估本次模拟。')}</p>
  {s.water&&<p>{t('接水')} · {s.water.firstImpact.sinkMps.toFixed(1)} m/s · {Math.round(s.water.firstImpact.waterSpeed*KT)} kt · {t('损伤')} {Math.round(s.water.damage*100)}%</p>}
  {td&&<p>{s.offField.strip.toUpperCase()} · {td.part} · {td.normalSpeed.toFixed(1)} m/s · {Math.round(td.speed*KT)} kt</p>}
  <div className="history-score-breakdown">{[[t('乘员安全'),'safety',50],[t('场地选择'),'site',25],[t('接地表现'),'contact',25]].map(([name,key,max])=><div key={key}><span>{name}</span><b>{r.scores[key]} / {max}</b></div>)}</div>
  <div className="card-actions"><button className="primary-button" onClick={onRestart}>重试完整关卡</button><button className="text-button" onClick={onRetry}>{t('阶段重试')}</button></div>
 </section>;
}
