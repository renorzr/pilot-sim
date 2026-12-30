import {clamp} from '../../sim/constants.js';

const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};

// Fixed first encounter. Later passes have bounded, independently drawn
// convection, transport, crosswind and sink. Metres, seconds, m/s.
export function stormFor(seed,round,start){
 let n=(seed^Math.imul(round,0x9e3779b9))>>>0;
 function draw(){n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;}
 if(round===1)return {round,start,z:1250,delay:148,cross:12,sink:6.4,loss:15,peak:1,phase:0};
 return {round,start,z:1050+draw()*800,delay:128+draw()*24,cross:4+draw()*4,
  sink:1.1+draw()*1.9,loss:2+draw()*3,peak:.65+draw()*.32,phase:draw()*6.28};
}

// A rain shaft travels from Victoria Harbour across the curved final.
// Decelerate near Kowloon so a slightly early/late arrival still meets it.
export function rainCell(storm,time){
 const t=time-storm.start-storm.delay,travel=t<0?t*21:t*6;
 return {x:250-travel,z:storm.z+travel*.43,rx:1820,rz:1690,peak:storm.peak};
}
export function echo(cell,x,z){
 const r=Math.hypot((x-cell.x)/cell.rx,(z-cell.z)/cell.rz);
 return cell.peak*smooth(1.35-r);
}

// Clear the background over the outbound leg, after escaping the core.
function background(storm,time){
 if(storm.round!==1)return 0;
 return storm.escape==null?1:1-smooth((time-storm.escape-25)/50);
}

export function localRain(storm,position,time){
 const intensity=echo(rainCell(storm,time),position.x,position.z);
 const heavy=background(storm,time);
 return {rain:.045+.375*heavy+(.95-.37*heavy)*intensity,
  visibility:14000-9000*heavy-(11500-8800*heavy)*intensity,
  overcast:.48+.30*heavy+(.52-.30*heavy)*intensity};
}

export function stormWind(storm,{x,y,z},time,wind){
 const cell=rainCell(storm,time),wet=echo(cell,x,z)/cell.peak;
 const heavy=background(storm,time),t=time-storm.start+storm.phase;
 const gust=Math.sin(t*.68)+.5*Math.sin(t*1.6);
 const air=smooth((y-5)/35),low=smooth((350-y)/140);
 const local=wet*low*(storm.factor??1);
 // Outflow initially strengthens the easterly, then removes the
 // headwind and adds a descending core. Never edit aircraft velocity.
 const ahead=smooth((z-cell.z+300)/850);
 const core=local*(1-ahead)*air;
 const east=4+7*heavy+gust*(.75+1.25*heavy)+local*(2+4*heavy)*ahead;
 wind.x=east*.85+local*(storm.cross-3-6*heavy);
 wind.z=east*.53-core*storm.loss;
 wind.y=air*gust*(.25+.27*heavy)-storm.sink*core;
 // Scale the warning input with the actual wind increment. Later
 // rain shafts generally produce caution-level shear only.
 return Math.max(core*(storm.loss+storm.sink)/21.4,local*.13)*air;
}
