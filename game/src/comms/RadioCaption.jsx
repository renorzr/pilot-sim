import {taxiRange} from '../missions/taxi-speed.js';
import {tacaSpeaker} from '../history/taca110/media.js';
import {cx780Speaker} from '../history/cx780/media.js';
import {radioLineText} from '../i18n/index.js';

export function RadioCaption({state,radio,language}){
 const line=radio.active;
 return <aside className={`radio-caption ${state.taca110?'taca110 ':''}${line.role} ${line.emergency||''}`}
  aria-label="自动无线电通话">
  <span>{state.taca110?tacaSpeaker(line.role,language):
   state.ural178?(line.role==='tower'?(language==='zh'?'茹科夫斯基 · 空管':'Zhukovsky · ATC'):(language==='zh'?'乌拉尔航空 178':'Ural Airlines 178')):
   state.kaiTak?(line.role==='tower'?'香港塔台':line.role==='pilot'?'机长 · 华航605':'副驾驶 · 机内协作'):
   state.cx780?cx780Speaker(line.speaker,language):
   state.af447?(line.speaker==='pilot'?'操纵副驾驶 · 法航447':'监控副驾驶 · 机内协作'):
   state.sichuan?(line.speaker==='second'?'第二机长 · 机内协作':line.speaker==='cabin'?'乘务长':line.role==='tower'?'成都空管':line.role==='pilot'?'机长 · 四川8633':'副驾驶 · 机内协作'):
   state.qf32?(line.speaker==='checker'?'检查机长 · 机内协作':line.speaker==='fire'?'机场消防':line.role==='tower'?'新加坡空管':line.role==='pilot'?'机长 · 澳航32':line.role==='pa'?'客舱广播':'副驾驶 · 机内协作'):
   line.role==='copilot'?'副驾驶 · 机内协作':line.role==='pa'?'客舱广播':state.historical?(line.role==='tower'?'纽约空管':'机长 · Cactus 1549'):line.role==='tower'?(state.airportId!=='training'?'塔台 · 场景频道':'塔台 · 118.700'):line.flight?(language==='en'?'Pilot · ':'飞行员 · ')+line.flight.number:'飞行员 · 云际320'}
   <small>{line.event==='ground-speed'?taxiRange:line.emergency==='distress'?'遇险通话':line.emergency==='urgency'?'紧迫通话':'自动通话'}</small></span>
  <p translate="no">{radioLineText(line,state.taca110?radio.language:language)}</p>
 </aside>;
}
