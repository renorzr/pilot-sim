import {clamp} from '../sim/constants.js';

// Clock degrees from twelve. Interpolate between printed marks, including
// the expanded low end of the ASI and the mirrored halves of the IVSI.
function scale(points){
 return input=>{
  const value=clamp(input,points[0][0],points.at(-1)[0]);
  for(let i=1;i<points.length;i++){
   const [x,y]=points[i],[a,b]=points[i-1];
   if(value<=x)return b+(y-b)*(value-a)/(x-a);
  }
  return NaN;
 };
}
export const airspeedAngle=scale([[60,0],[80,30],[100,60],[140,120],[160,148],[180,165],[200,181],[250,220],[300,250],[350,282],[400,317],[450,344]]);
export const altitudeAngle=ft=>ft*.36;
const deflection=scale([[0,0],[1000,60],[2000,107],[4000,137],[6000,180]]);
export const verticalAngle=fpm=>-90+Math.sign(fpm)*deflection(Math.abs(fpm));
export const radioAngle=scale([[0,-150],[100,-60],[200,0],[300,30],[500,60],[1000,100],[2500,150]]);
export const fanAngle=pct=>45+clamp(pct,0,120)*2.25;
export const thrustAngle=kn=>clamp(kn,-40,100)*2-60;
export const N1_LIMIT=106;

// The last drum carries 00/20/40/60/80 as pairs. Higher drums engage only
// during the last pitch of a carry. No animation state survives a seek.
export function counterWheel(value,place,step=1){
 const index=Math.floor(value/place),radix=step===20&&place===20?5:10;
 const travel=clamp((value-index*place-(place-step))/step,0,1);
 const digit=i=>radix===5?String((i%radix)*step).padStart(2,'0'):String(i%10);
 return {current:digit(index),next:digit(index+1),travel};
}
export function altitudeDrums(feet){
 const magnitude=Math.abs(feet);
 return [10000,1000,100,20].map(place=>counterWheel(magnitude,place,20));
}
export function radioDrums(feet){
 return [1000,100,10,1].map(place=>{
  const drum=counterWheel(feet,place);
  // Keep the incoming 1 on the drum when rolling out of a leading blank.
  if(place>1&&feet<place)drum.current=' ';
  return drum;
 });
}
export const hasMainPower=source=>['EXT','GEN','APU'].includes(source);

export function mcpDigits(window,value,powered){
 const width=window==='alt'?5:3;
 if(!powered||!Number.isFinite(value))return ' '.repeat(width);
 const rounded=Math.round(value);
 const number=window==='hdg'?((rounded%360)+360)%360:rounded;
 if(number<0||number>=10**width)return ' '.repeat(width);
 return String(number).padStart(width,window==='spd'?' ':'0');
}

// abcdef clockwise from top, g across the middle.
export const segments=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
