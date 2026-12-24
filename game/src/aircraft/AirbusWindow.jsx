import {memo} from 'react';
import {bars,segments} from './seven-segment.js';

const glyphs={...segments,'-':'g'};
const paths=Object.entries(bars);

// Each sign has its own cell so a negative command keeps all four digits.
export const AirbusWindow=memo(function AirbusWindow({id,digits,dot}){
 const vertical=id==='vs',signed=vertical&&digits.length===5;
 const cells=vertical?5:digits.length;
 const label=digits?digits+(dot?' ●':''):'OFF';
 return <svg className="airbus-digits" role="img" aria-label={id.toUpperCase()+' '+label}
  viewBox={`0 0 ${cells*18+(vertical?0:12)} 28`}>
  {digits&&<>
   {signed&&<g className="lit" transform="translate(2 2)">
    <path d={bars.g}/>{digits[0]==='+'&&<path d="M5.8 6H8.2V18H5.8Z"/>}
   </g>}
   {[...digits.slice(signed?1:0)].map((digit,i)=>
    <g key={i} transform={`translate(${2+18*i+(vertical?signed?18:9:0)} 2)`}>
     {paths.map(([key,d])=><path key={key} d={d} className={glyphs[digit].includes(key)?'lit':'dim'}/>)}
    </g>)}
   {!vertical&&<circle cx={cells*18+5} cy="14" r="4.4" className={dot?'lit':'dim'}/>}
  </>}
 </svg>;
});
