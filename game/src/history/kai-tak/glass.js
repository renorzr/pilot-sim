// Radial sweep in B-165 frame coordinates. Track wetness by blade
// angle, including the return stroke and the last sweep before parking.
const bins=48;
export const makeGlass=()=>({wiper:false,sweep:0,water:0,bands:Array(bins).fill(0)});
const blade=phase=>(1-Math.cos(phase*2*Math.PI))/2;
export function updateGlass(k,rain,dt){
 const deposit=water=>Math.min(1,water+dt*(rain*.42-water*.35));
 k.water=deposit(k.water);
 const from=blade(k.sweep);
 if(k.wiper||k.sweep>0){
  k.sweep+=dt/1.5;
  if(k.sweep>=1)k.sweep=k.wiper?k.sweep%1:0;
 }
 const to=blade(k.sweep);
 for(let i=0;i<bins;i++){
  const wiped=(k.wiper||from>0)&&i<=bins*Math.max(from,to)&&i+1>=bins*Math.min(from,to);
  k.bands[i]=wiped?0:deposit(k.bands[i]);
 }
}

const pivot=739,base=436,arc=1.46;
const drops=Array.from({length:2250},(_,i)=>{
 const seed=n=>Math.abs(Math.sin(i*239.4+n*79.1)*3517)%1;
 return {x:1585*seed(1),y:440*seed(2),r:.75+seed(3)*2.9,rate:seed(4),threshold:seed(5)};
});
export function drawGlass(c,k,time){
 c.clearRect(0,0,1585,460);
 for(const p of drops){
  const y=(p.y+time*(3+17*p.rate))%440;
  const dx=p.x-pivot,dy=base-y,r=Math.hypot(dx,dy);
  const bin=Math.floor((Math.atan2(dx,dy)/arc+1)*bins/2);
  const water=r>65&&r<424?k.bands[bin]??k.water:k.water;
  if(p.threshold>=water)continue;
  c.fillStyle='rgba(37,59,73,.32)';
  c.beginPath();c.ellipse(p.x,y,p.r,p.r*(1.3+p.rate),-.18,0,2*Math.PI);c.fill();
  c.fillStyle='rgba(238,250,255,.68)';
  c.fillRect(p.x-p.r*.7,y-p.r,p.r,1.3);
 }
 c.save();c.translate(pivot,base);c.rotate(arc*(2*blade(k.sweep)-1));
 c.fillStyle='#24272a';c.fillRect(-4,-270,8,270);c.fillRect(-9,-424,12,359);
 c.fillStyle='#72777b';c.fillRect(-7,-424,2,359);c.restore();
}
