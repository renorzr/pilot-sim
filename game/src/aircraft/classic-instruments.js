import {FT,KT,RAD,clamp,SEA_LEVEL_DENSITY} from '../sim/constants.js';
import {indicatedAirspeed,indicatedSpeedValid} from '../sim/air-data-sensors.js';
import {altitudeMSLFt} from '../sim/altitude.js';
import {flightLimits} from '../sim/flight-envelope.js';
import {radioIndication,RA_LIMIT} from './classic-radio-altimeter.js';
import {targetSpeed} from '../flight.js';
import {airspeedAngle,altitudeAngle,altitudeDrums,counterWheel,verticalAngle,radioAngle,fanAngle,thrustAngle,N1_LIMIT,hasMainPower} from './classic-scales.js';

const ivory='#fff7df',amber='#ffc56a',red='#ff5747',green='#a3f7ae',black='#090c0e';
function gradient(c,y,r,colors){
 const g=c.createLinearGradient(0,y-r,0,y+r);
 colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
 return g;
}
function plate(c,x,y,w,h,r,color){
 c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
function disc(c,x,y,r,color){
 c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
}
function print(c,x,y,text,size,color=ivory,width=200){
 c.textAlign='center';c.textBaseline='middle';c.font='bold '+size+'px Arial, sans-serif';
 c.fillStyle=color;c.fillText(text,x,y,width);
}
function mark(c,deg,r,length,width=1.25,color=ivory){
 c.save();c.rotate(deg*RAD);c.fillStyle=color;c.fillRect(-width/2,-r,width,length);c.restore();
}
// Fine keyline around the printed numerals.
function numeral(c,deg,r,text,size=14,width=22){
 const x=r*Math.sin(deg*RAD),y=-r*Math.cos(deg*RAD);
 c.textAlign='center';c.textBaseline='middle';c.font='bold '+size+'px Arial, sans-serif';
 c.strokeStyle=black;c.lineWidth=2;c.strokeText(text,x,y,width);
 c.fillStyle=ivory;c.fillText(text,x,y,width);
}
function face(c,x,y,r,draw,foreground){
 c.save();c.translate(x,y);
 plate(c,-r-2,-r-2,2*r+4,2*r+5,11,'#121a20');
 plate(c,-r-1,-r-1,2*r+2,2*r+1,10,gradient(c,0,r,['#72808b','#404d59','#293540']));
 for(const dx of [-1,1])for(const dy of [-1,1]){
  c.save();c.translate(dx*(r-8),dy*(r-8));
  disc(c,0,1,4,'#93a0a7');disc(c,0,0,4,'#10161a');
  c.rotate(dx*dy*.7);c.fillStyle='#58626b';c.fillRect(-3,-.7,6,1.4);c.restore();
 }
 disc(c,0,1,r+1,'#1c2226');
 disc(c,0,0,r,gradient(c,0,r,['#a6aba9','#333b41','#090d10']));
 disc(c,0,0,r-2,gradient(c,0,r,['#060a0d','#20272c','#4a5356']));
 disc(c,0,0,r-6,gradient(c,0,r,['#070809','#14171b','#090b0d']));
 const legends=[];
 draw(r-8,(...args)=>legends.push(args));
 for(const args of legends)numeral(c,...args);
 // Counter instruments carry the hand above both the drums and printed scale.
 foreground?.(r-8);
 const glint=c.createLinearGradient(-r,-r*.7,r,r);
 glint.addColorStop(0,'#d9f2ff35');glint.addColorStop(.32,'#cee8ff08');glint.addColorStop(.33,'#daedff00');
 disc(c,0,0,r-5,glint);c.restore();
}
function cap(c){
 disc(c,1,1,7,'#000a');disc(c,0,0,6,gradient(c,0,6,['#8e979b','#191e20']));
 disc(c,0,0,4.2,'#121517');disc(c,-.4,-.7,1.8,'#aaaa9d');
}
function pointer(c,angle,length,color=ivory){
 needle(c,angle,length,color);
 cap(c);
}
function needle(c,angle,length,color=ivory){
 c.save();
 c.rotate(angle*RAD);c.lineJoin='round';
 c.shadowColor='#000';c.shadowBlur=3;c.shadowOffsetY=2;
 c.beginPath();c.moveTo(-2,6);c.lineTo(-1.3,-length+12);c.lineTo(-3.5,-length+12);
 c.lineTo(0,-length);c.lineTo(3.5,-length+12);c.lineTo(1.3,-length+12);c.lineTo(2,6);c.closePath();
 c.strokeStyle=black;c.lineWidth=1.6;c.stroke();c.fillStyle=color;c.fill();c.restore();
}
function flag(c,text,x=0,y=0){
 plate(c,x-20,y-9,40,18,1,'#a9261e');print(c,x,y+.5,text,14);
}
function windowBox(c,x,y,w,h){
 plate(c,x-w/2-1.5,y-h/2-1.5,w+3,h+3,2,gradient(c,y,h/2,['#000','#897e62']));
 plate(c,x-w/2,y-h/2,w,h,1,'#030404');
}
function wheel(c,x,y,w,h,{current,next,travel},mask=false){
 c.save();c.beginPath();c.rect(x-w/2,y-h/2,w,h);c.clip();
 function row(text,dy){
  if(mask&&text==='0')plate(c,x-w/2,y+dy-h/2,w,h,0,'#5bc384');
  else print(c,x,y+dy+.6,text,h*.94,ivory,w-.5);
 }
 row(current,travel*h);row(next,(travel-1)*h);
 plate(c,x-w/2,y-h/2,w,h,0,gradient(c,y,h/2,['#000b','#fff1','#0000','#0000','#000b']));
 c.restore();
}
function altimeter(c,ft,valid){
 face(c,433,79,75,(r,legend)=>{
  for(let v=0;v<1000;v+=20){
   const a=altitudeAngle(v);
   mark(c,a,r,v%100?6:11,v%100?1.4:2.4);
   if(!(v%100))legend(a,49,v/100,16);
  }
  print(c,0,22,'ALT',13);print(c,0,35,'100 FT',11);
  windowBox(c,0,-17,70,23);
  if(!valid){flag(c,'ALT',0,-17);return;}
  const [ten,one,hundred,pair]=altitudeDrums(ft);
  if(ft<0)flag(c,'NEG',-19,-17);
  else{
   wheel(c,-26,-17,16,23,ten,ft<10000);
   wheel(c,-9,-17,16,23,one);
  }
  wheel(c,7,-17,13,20,hundred);
  wheel(c,24,-17,20,18,pair);
 },r=>{
  if(valid)pointer(c,altitudeAngle(ft),r);
 });
}
function airspeed(c,kt,mach,limit,target,valid){
 face(c,81,79,75,(r,legend)=>{
  for(let v=60;v<=450;v+=v<100?5:v<180?2:5){
   const major=v<=180?v%20===0:v%50===0;
   mark(c,airspeedAngle(v),r,major?10:v%10?4:6,major?2:1);
  }
  for(const v of [60,80,100,120,140,160,180,200,250,300,350,400]){
   // Tight cluster on the bottom arc. The printed legends sit slightly
   // to either side of their ticks, leaving the tick angles unaltered.
   const offset=({160:-4,180:1,200:8})[v]??0;
   legend(airspeedAngle(v)+offset,v>=100&&v<=140||v>=300?45:49,v,13,v>=160&&v<=200?17:20);
  }
  if(valid&&mach>=.4&&mach<1){
   windowBox(c,0,-22,41,17);
   print(c,-14,-21,'M.',11);print(c,29,12,'KT',10);
   wheel(c,0,-22,12,17,counterWheel(mach*100,10));
   wheel(c,13,-22,12,17,counterWheel(mach*100,1));
  }else print(c,0,-22,'KNOTS',12);
  windowBox(c,0,22,43,18);
  if(!valid){flag(c,'A/S',0,22);return;}
  if(kt>45){
   [100,10,1].forEach((place,i)=>wheel(c,(i-1)*14,22,13,18,counterWheel(kt,place)));
  }
  c.save();c.rotate(airspeedAngle(limit)*RAD);
  for(let i=0;i<8;i++){
   c.fillStyle=i%2?ivory:red;c.fillRect(-2.6,-r+i*7,5.2,7);
  }
  c.restore();
  mark(c,airspeedAngle(target),r+5,11,5,amber);
 },r=>{
  if(valid)pointer(c,airspeedAngle(kt),r);
 });
}
function verticalSpeed(c,fpm,valid){
 face(c,433,237,75,(r,legend)=>{
  for(const sign of [-1,1]){
   for(let v=100;v<6000;v+=v<1000?100:500){
    const a=verticalAngle(sign*v),major=[500,1000,2000,4000].includes(v);
    mark(c,a,r,major?11:6,major?2.4:1.5);
    if(major)legend(a,48,v===500?'.5':v/1000,15);
   }
  }
  for(const v of [0,6000]){
   mark(c,verticalAngle(v),r,12,2.5);
   legend(verticalAngle(v),48,v/1000,16);
  }
  print(c,0,-24,'VERTICAL',12,ivory,51);print(c,0,-11,'SPEED',12);
  print(c,0,23,'1000 FPM',12,ivory,50);
  pointer(c,verticalAngle(valid?fpm:0),r);
  if(!valid)flag(c,'OFF',22,2);
 });
}
function radio(c,{dh,reading,flag:failed,light}){
 face(c,81,237,75,(r,legend)=>{
  // Fixed lower mask. Do not draw a parked hand or even its shadow.
  c.beginPath();c.moveTo(0,0);c.arc(0,0,r+2,73*RAD,107*RAD);c.closePath();
  c.fillStyle=gradient(c,32,34,['#111417','#30373b','#171c21']);c.fill();
  for(let v=0;v<=RA_LIMIT;v+=v<200?10:v<500?50:v<1000?100:250){
   const a=radioAngle(v),major=[0,50,100,150,200,300,500,1000,1500,2500].includes(v);
   mark(c,a,r,major?11:5,major?2.4:1.3);
   if(major){
    // Separate the four-digit legends from each other and the DH mask.
    const offset=({1000:-5,1500:1,2500:-4})[v]??0;
    legend(a+offset,v===1000||v===1500?42:47,v,13,v>=1000?25:19);
   }
  }
  print(c,0,-21,'RA FT',13);
  print(c,0,38,'DH',10,amber);
 },r=>{
  // The rim of the cursor stays visible when the hand is directly on DH.
  c.save();c.rotate(radioAngle(dh)*RAD);
  c.beginPath();c.moveTo(-7,-r-6);c.lineTo(7,-r-6);c.lineTo(7,-r);
  c.lineTo(0,-r+7);c.lineTo(-7,-r);c.closePath();
  c.lineWidth=1.6;c.strokeStyle=black;c.stroke();c.fillStyle=amber;c.fill();c.restore();
  if(reading!==null)needle(c,radioAngle(reading),r);
  cap(c);
  if(failed)flag(c,'OFF',0,18);
  // Recessed amber lens in the upper left of the instrument case.
  disc(c,-64,-64,12,'#15181b');
  disc(c,-64,-64,10,gradient(c,-64,10,light?['#fff9ba','#ffb000']:['#775435','#362515']));
  print(c,-64,-63,'DH',10,light?'#522400':'#b39671');
 });
}

function horizon(c,s,main){
 c.save();c.translate(257,110);
 plate(c,-92,-104,184,306,12,gradient(c,0,140,['#252d32','#091015','#27333c']));
 plate(c,-87,-99,174,296,9,'#060a0d');
 c.save();c.beginPath();c.arc(0,0,76,0,Math.PI*2);c.clip();
 c.save();c.rotate(-s.roll);
 const pitchScale=3.15;
 c.translate(0,s.pitch/RAD*pitchScale);
 c.fillStyle='#257fae';c.fillRect(-110,-450,220,450);
 c.fillStyle='#8e5b35';c.fillRect(-110,0,220,450);
 for(let pitch=-90;pitch<=90;pitch+=2.5){
  const y=-pitch*pitchScale;
  if(Math.abs(y+s.pitch/RAD*pitchScale)>85)continue;
  const major=pitch%10===0,w=pitch===0?100:major?25:pitch%5?6:13;
  c.fillStyle='#fff';c.fillRect(-w,y-1,w*2,pitch===0?3:1.6);
  if(major&&pitch)for(const side of [-1,1])print(c,side*36,y,Math.abs(pitch),12);
 }
 c.restore();
 if(main&&s.flightDirector&&s.guidance){
  c.fillStyle='#ff65e4';
  c.fillRect(-45,clamp((s.pitch-s.guidance.pitch)/RAD*pitchScale,-45,45)-1.5,90,3);
  c.fillRect(clamp((s.guidance.roll-s.roll)*140,-45,45)-1.5,-45,3,90);
 }
 c.restore();
 for(const a of [-60,-45,-30,-20,-10,0,10,20,30,45,60])mark(c,a,Math.abs(a)%30?83:88,Math.abs(a)%30?6:11,a?2.5:4);
 c.save();c.rotate(-s.roll);c.fillStyle=ivory;c.beginPath();c.moveTo(0,-76);c.lineTo(-6,-64);c.lineTo(6,-64);c.fill();c.restore();
 for(const side of [-1,1]){
  c.beginPath();c.moveTo(58*side,0);c.lineTo(21*side,0);c.lineTo(21*side,10);
  for(const [color,w] of [[ivory,7],[black,3]]){c.lineWidth=w;c.strokeStyle=color;c.stroke();}
 }
 plate(c,-5,-4,10,8,1,ivory);plate(c,-3,-2,6,4,0,black);
 if(main){
  print(c,0,101,s.autoPilot?'CMD A':'MANUAL',17,green);
  print(c,0,128,[s.locCaptured?'LOC':'',s.gsCaptured?'G/S':s.apprArmed?'APP':'',s.flightDirector?'FD':''].filter(Boolean).join('   '),16);
  print(c,0,156,s.autoThrustActive?'A/T SPD':s.autoThrust?'A/T ARM':'A/T OFF',15,green);
 }else{
  print(c,0,100,'STANDBY',16,amber);
  const speed=indicatedAirspeed(s)*KT,alt=altitudeMSLFt(s);
  print(c,0,128,(Number.isFinite(speed)?Math.round(speed):'–')+' KT',18);
  print(c,0,156,(Number.isFinite(alt)?Math.round(alt):'–')+' FT',18);
 }
 c.restore();
}
function panel(c,s,width){
 c.fillStyle=gradient(c,158,158,s.timeOfDay==='night'?['#263139','#131b22']:['#586b7a','#394956']);
 c.fillRect(0,0,width,316);
}
export function primary(c,s,testing=false){
 panel(c,s,514);
 const main=hasMainPower(s.systems.power.source),ft=altitudeMSLFt(s),ias=indicatedAirspeed(s)*KT;
 // Same density and ISA temperature approximation as the simulated VMO/MMO.
 const sound=Math.sqrt(1.4*287.05*(288.15-.0065*clamp(ft/FT,0,11000)));
 const mach=ias/KT/Math.sqrt(s.airData.density/SEA_LEVEL_DENSITY)/sound;
 airspeed(c,ias,mach,flightLimits(s).airframeKt,targetSpeed(s),main&&indicatedSpeedValid(s)&&Number.isFinite(ias));
 altimeter(c,ft,main&&Number.isFinite(ft));
 radio(c,radioIndication(s,testing));
 verticalSpeed(c,s.verticalSpeed*FT*60,main&&Number.isFinite(s.verticalSpeed));
 horizon(c,s,main);
}

function engineGauge(c,x,y,value,fan){
 face(c,x,y,58,(r,legend)=>{
  const angle=fan?fanAngle:thrustAngle;
  for(let v=fan?0:-40;v<=(fan?120:100);v+=5){
   const major=v%20===0,a=angle(v);
   mark(c,a,r,major?8:v%10?3:5,major?2:1);
   if(major)legend(a,32,v,12,17);
  }
  if(fan)mark(c,angle(N1_LIMIT),r+1,12,3.5,red);
  print(c,0,fan?-13:14,fan?'N1 %':'kN',11);
  if(!Number.isFinite(value)){flag(c,'OFF');return;}
  pointer(c,angle(value),r,fan?green:ivory);
  const y=fan?-40:40;
  windowBox(c,0,y,34,14);
  print(c,0,y+.5,value.toFixed(1),14,fan?(value>=N1_LIMIT?red:green):ivory,33);
 });
}
export function engines(c,s){
 panel(c,s,259);
 s.engines.forEach((e,i)=>{
  const x=66+i*127;
  engineGauge(c,x,64,e.n1,true);
  engineGauge(c,x,187,e.thrustN/1000,false);
  plate(c,x-58,251,116,26,4,'#10171c');
  print(c,x,265,e.start.toUpperCase(),15,e.status==='running'?green:amber,108);
 });
 plate(c,8,282,243,27,4,'#141e25');
 print(c,129,296,'BUS '+s.systems.power.source+'   APU '+s.systems.power.apu.toUpperCase(),15,ivory,228);
}
