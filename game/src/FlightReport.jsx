import {AirplaneTilt,Star,X} from '@phosphor-icons/react';
import {CloudlineMark} from './BrandMark.jsx';
import {MenuButton} from './MenuComponents.jsx';
import {useLanguage} from './i18n/hooks.js';

export function FlightReport({children,onClose,success,history=false,outcome,identity}){
 const language=useLanguage();
 return <>
  <div className="report-brand" aria-hidden="true"><CloudlineMark/></div>
  <section className={`flight-card result-card level-result ${history?'history-result':'boarding-pass'} ${success?'success':''}`}
   role="dialog" aria-modal="false" aria-labelledby="report-heading" data-outcome={outcome}>
   <header className="report-header">
    <strong id="report-heading">飞行报告</strong>
    {language==='zh'&&<small aria-hidden="true">FLIGHT REPORT</small>}
    {identity&&<span className="result-aircraft">{identity}</span>}
    <MenuButton className="close-result" onClick={onClose} aria-label="收起结算窗口"><X/></MenuButton>
   </header>
   {children}
  </section>
 </>;
}

function Airport({airport}){
 return <div><b>{airport.iata}</b><span>{airport.shortName}</span></div>;
}

export function ReportRoute({route}){
 return <>
  <div className="report-route">
   <Airport airport={route.origin}/>
   <div className="report-path" aria-hidden="true"><AirplaneTilt weight="fill"/></div>
   <Airport airport={route.destination}/>
  </div>
  {route.planned&&<p className="report-diversion">
   {route.diversion==='return'?'返航':'备降'} · <span>原定目的地</span> <b>{route.planned.iata}</b> {route.planned.shortName}
  </p>}
 </>;
}

export function ReportScore({score,stars}){
 return <>
  <strong className="score" aria-label={`${score} 分`}>{score}</strong>
  {stars>0&&<div className="result-stars" role="img" aria-label={`${stars} 星`}>
   {[1,2,3].map(n=><Star key={n} aria-hidden="true" weight={n<=stars?'fill':'regular'}/>)}
  </div>}
 </>;
}
