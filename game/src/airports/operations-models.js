import {HEAVY,TMX} from '../traffic/tractors.js';
import * as THREE from 'three';

// One vertex-colour batch per template. All dimensions in metres, nose -Z.
const white=0xf5f6f7,metal=0xabb5c2,dark=0x222932,glass=0x203c53,yellow=0xffb120;
function model(){
 const positions=[],colors=[];
 function face(color,a,b,c,d){
  const rgb=new THREE.Color(color);
  for(const p of d?[a,b,c,a,c,d]:[a,b,c]){
   positions.push(...p);
   colors.push(rgb.r,rgb.g,rgb.b);
  }
 }
 function box(color,x,y,z,w,h,l,slope=0){
  const corner=(i,j,k)=>[x+i*w/2,y+j*h/2+k*slope/2,z+k*l/2];
  for(const i of [-1,1]){
   face(color,corner(i,1,1),corner(i,-1,1),corner(i,-1,-1),corner(i,1,-1));
   face(color,corner(1,i,1),corner(-1,i,1),corner(-1,i,-1),corner(1,i,-1));
   face(color,corner(1,1,i),corner(-1,1,i),corner(-1,-1,i),corner(1,-1,i));
  }
 }
 function loft(color,x,y,rings,count=10){
  function point([z,r,dy=0],i){
   const t=2*Math.PI*i/count;
   return [x+Math.cos(t)*r,y+dy+Math.sin(t)*r,z];
  }
  for(let j=1;j<rings.length;j++)for(let i=0;i<count;i++){
   const a=rings[j-1],b=rings[j];
   face(color,point(a,i),point(a,i+1),point(b,i+1),point(b,i));
  }
 }
 function tire(x,z,r,w,segments=8){
  function rim(side,i,size){
   const a=i*2*Math.PI/segments;
   return [x+side*w/2,r+size*Math.sin(a),z+size*Math.cos(a)];
  }
  for(let i=0;i<segments;i++){
   face(dark,rim(-1,i,r),rim(-1,i+1,r),rim(1,i+1,r),rim(1,i,r));
   for(const side of [-1,1]){
    face(dark,rim(side,i,r),rim(side,i+1,r),rim(side,i+1,r/2),rim(side,i,r/2));
    face(metal,rim(side,i,r/2),rim(side,i+1,r/2),rim(side,i,0));
   }
  }
 }
 return {face,box,loft,tire,finish(){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
 }};
}

// Normalised to a 36 x 38 m single aisle. Scale each instance to its fleet.
export function airliner(near,paint,detail=near){
 const {face,box,loft,tire,finish}=model();
 if(paint){
  face(white,[0,5,10],[0,12,16],[0,12,18],[0,5,17]);
  for(const i of [-1,1]){
   face(white,[i*18,4,6],[i*18,4,7.5],[i*18,5.7,7.8],[i*18,5.7,7.25]);
   if(near){
    box(white,i*1.96,3.66,0,.07,.34,28);
    loft(white,i*5.8,1.82,[[-4,1.17],[-1.2,1.04]],10);
   }
  }
  return finish();
 }
 loft(white,0,4,near?[[-19,.06,-.45],[-18,1,-.32],[-16,1.8],[-14,2],[10,2],[15,1.4,.42],[19,.1,1]]:
  [[-19,0],[-15,2],[11,2],[19,0,1]],near?12:6);
 for(const i of [-1,1]){
  face(metal,[0,3,-3.6],[i*18,4,6],[i*18,4,7.5],[0,3,4.2]);
  face(metal,[0,4.7,12],[i*6.5,5.3,16],[i*6.5,5.3,17.4],[0,4.7,16]);
  if(!near)continue;
  box(metal,i*5.8,2.85,-1.6,.43,1.35,3);
  loft(dark,i*5.8,1.82,[[-4.03,0],[-4.03,1.12],[-1,1],[-.5,.64],[-.5,0]]);
  box(metal,i*3,1.6,2.3,.25,2.8,.25);
  if(detail)tire(i*3,2.3,.58,1);
  else box(dark,i*3,.58,2.3,1,1.16,1.1);
  face(glass,[0,4.38,-18.51],[i*1.55,4.4,-16.72],[i*1.52,5,-16],[0,5,-17.96]);
  if(!detail){box(glass,i*1.972,4.38,0,.08,.32,22);continue;}
  for(let z=-11.8;z<11;z+=.86)box(glass,i*1.972,4.38,z,.08,.43,.34);
  for(const z of [-13.15,11.8]){
   box(metal,i*1.97,4,z,.1,1.92,1.12);
   box(white,i*2.03,4,z,.04,1.79,.96);
   box(glass,i*2.06,4.4,z,.03,.37,.28);
  }
 }
 return finish();
}

export function cabinWindows(){
 const {face,finish}=model();
 for(const x of [-2.02,2.02])for(let z=-11.8;z<11;z+=.86){
  face(white,[x,4.2,z-.14],[x,4.2,z+.14],[x,4.56,z+.14],[x,4.56,z-.14]);
 }
 return finish();
}

export function airbridge(){
 const {box,finish}=model();
 box(metal,0,0,0,1,3,3.2);
 box(glass,0,0,0,.99,1.25,3.25);
 box(white,0,1.55,0,1,.16,3.4);
 return finish();
}

// Front bumper at local zero, rear of the last trailer at +length.
// Cab and power unit sit behind the open fork. The centre of the throat
// stays empty even in the distant mesh. Actuators and wheels are instanced.
export function tractorBody(v,detail=true){
 const {box,finish}=model(),{length:l,width:w,height:h,opening:o}=v;
 const heavy=v===HEAVY,cab=v.bar?1.45:heavy?4.5:3.87;
 const paint=v.bar?yellow:heavy?0xf18b23:0x1294ad;
 const deck=heavy?1.26:v.bar?.97:1.04;
 const start=o? -v.pin+1.18:0;
 // Leave wheel wells clear across the complete steering range.
 for(const z of [v.front,v.rear])box(metal,0,v.radius,z,v.track,.13,.15);
 const well=Math.hypot(v.radius,(w-v.track)/2)+.035;
 box(dark,0,deck/2+.14,(start+l)/2,v.track-2*well,deck-.28,l-start);
 for(const [a,b] of [[start,v.front-well],[v.front+well,v.rear-well],[v.rear+well,l]]){
  if(b>a)box(dark,0,.55,(a+b)/2,w-.13,.46,b-a);
 }
 box(white,0,deck-.018,(start+l)/2,w,.114,l-start);
 box(paint,0,deck+.08,l-.85,w-.16,.18,1.62);
 if(o)for(const side of [-1,1]){
  const x=side*(w+o)/4;
  box(paint,x,.36,start/2,(w-o)/2,.32,start);
  box(white,x,.54,start/2,(w-o)/2,.1,start);
  box(dark,side*(o/2+.09),.38,start/2,.15,.18,start);
 }
 const cw=v.bar?w-.38:heavy?2.26:1.84;
 box(white,0,deck+.07,cab,cw,.19,1.59);
 box(glass,0,(h+deck)/2+.04,cab,cw-.06,h-deck-.14,1.51);
 box(white,0,h-.06,cab,cw+.08,.12,1.66);
 box(dark,0,h+.025,cab,.21,.05,.21);
 box(0xffa321,0,h+.12,cab,.16,.15,.16);
 if(detail){
  for(const side of [-1,1]){
   for(const z of [-.748,0,.748])box(white,side*(cw/2-.024),(h+deck)/2,cab+z,.07,h-deck,.064);
   box(dark,side*(cw/2+.075),h-.24,cab-.64,.16,.2,.09);
   for(let i=0;i<6;i++)box(dark,side*(w/2-.06),deck+.08,l-.33-i*.2,.06,.115,.09);
   if(heavy)box(white,side*1.58,deck+.19,5.15,.69,.41,2.68);
   for(const z of [.09,l-.09]){
    box(dark,side*(w/2-.27),.51,z,.51,.29,.18);
    box(z<1?0xfffadc:0xcb2714,side*(w/2-.27),.52,z,.31,.14,.2);
   }
  }
  for(let i=-4;i<=4;i++)box(dark,i*.17,.55,l,.075,.3,.026);
  if(v.bar)box(metal,0,.81,.08,.41,.23,.21);
 }
 return finish();
}
export function tugWheel(spec){
 const {tire,box,finish}=model(),r=spec.radius,w=spec.width-spec.track;
 tire(0,0,r,w,32);
 for(const side of [-1,1]){
  box(dark,side*w/2,r,0,.04,.14,.14);
  for(let j=0;j<8;j++)box(white,side*w/2,r+r*.36*Math.cos(j*Math.PI/4),r*.36*Math.sin(j*Math.PI/4),.03,.038,.038);
 }
 return finish();
}
export function apronNose(gear,wide){
 const {box,tire,finish}=model(),h=wide?3.8:2.6;
 box(metal,0,(h+gear.r)/2,0,.19,h-gear.r,.19);
 for(const side of [-1,1])tire(side*gear.r*.56,0,gear.r,gear.r*.56);
 return finish();
}
export function serviceVehicle(kind,length,detail=true,far=false,steerable=false){
 if(kind==='tug')return tractorBody(TMX,detail);
 const {box,loft,tire,finish}=model(),train=kind==='baggage',bus=kind==='bus';
 const guide=kind==='follow';
 const color=({follow:0xffdc00,fire:0xe43129,baggage:yellow,patrol:0x1855ac,bus:0x16888c})[kind]??white;
 const body=train?2.6:length,low=train||kind==='belt'||kind==='stairs';
 const h=low?1.5:bus?3.1:kind==='patrol'?1.65:2.46;
 const cab=guide||bus||kind==='van'||kind==='patrol'?body:2;
 function chassis(z,l,w){
  box(dark,0,.55,z,w,.38,l);
  if(far)return;
  for(const x of [-w/2,w/2])for(const axle of [-.31,.31]){
   if(steerable&&axle<0)continue;
   if(detail)tire(x,z+l*axle,.4,.31);
   else box(dark,x,.4,z+l*axle,.31,.8,.8);
  }
 }
 chassis(body/2,body,2);
 box(color,0,h/2+.32,cab/2,2.15,h-.64,cab);
 box(glass,0,h*.76,cab/2,2.18,h*.31,cab+.04);
 box(white,0,h,cab/2,2.2,.12,cab);
 if(guide){
  const black=0x101116;
  box(black,0,2.42,length-.14,2.58,1.59,.32);
  box(color,0,2.46,2.1,2.23,.14,4.2);
  box(black,0,3.26,length-.14,1.48,.12,.38);
  box(yellow,0,3.41,length-.14,1.3,.2,.31);
  for(const side of [-1,1]){
   for(let j=0;j<12;j++)box(black,side*1.08,1.01+.38*(j%2),(j+.5)*length/12,.05,.38,length/12);
   for(let j=0;j<3;j++)box(black,side*(.18+.36*j),1.08+.33*(j%2),length,.36,.33,.06);
  }
 }
 if(train)for(const z of [4.55,8.25]){
  chassis(z,3.4,1.85);
  box(metal,0,.42,z-1.92,.15,.12,.55);
  box(metal,0,1.18,z,1.85,1.07,3.35);
  box(yellow,0,1.53,z,1.89,.18,3.35);
 }
 if(kind==='fuel'){
  loft(metal,0,1.83,[[2.1,0],[2.2,1.08],[7.9,1.08],[8,0]]);
  box(0xf79015,0,1.8,5,2.19,.23,5.62);
 }else if(kind==='stairs'||kind==='belt'){
  box(dark,0,2.08,3,1.6,.18,6,-2.34);
  for(const i of [-1,1])box(yellow,i*.82,2.36,3,.12,.56,6,-2.34);
  if(detail&&kind==='stairs')for(let j=0;j<14;j++)box(white,0,3.38-j*.166,.21+j*.42,1.52,.18,.42);
 }else if(kind==='catering'){
  box(metal,0,1.77,4.6,1.33,2,4);
  box(white,0,3.42,4.55,2.4,2.28,4.85);
  box(0x299fc0,0,3.3,4.55,2.43,.35,4.86);
 }else if(kind==='fire'){
  box(color,0,1.6,5,2.28,2,6);
  box(metal,0,1.5,5,2.32,1.23,4);
  box(white,0,2.85,4,.28,.3,5);
 }
 return finish();
}

// A compact bitmap alphabet keeps registration marks crisp without a font
// request. Rows are three-bit masks, painted outwards on both sides.
const glyphs={
 A:'25755',B:'65656',C:'34443',D:'65556',E:'74647',F:'74644',H:'55755',
 J:'11152',L:'44447',M:'57755',N:'57775',O:'75557',Q:'25573',R:'65655',
 S:'74317',T:'72222',U:'55557',W:'55772',X:'55255',Z:'71247',3:'71317',6:'44757',7:'71122',
};
export function registration(code){
 const {face,finish}=model();
 for(const i of [-1,1])for(const [n,ch] of [...code].entries()){
  for(const [j,row] of [...glyphs[ch]].entries())for(let k=0;k<3;k++){
   if(!(Number(row)&(4>>k)))continue;
   const y=9.65-j*.35,z=15.7-i*(n*4+k-3)*.37,x=.04*i;
   face(white,[x,y,z-.19],[x,y,z+.19],[x,y+.36,z+.19],[x,y+.36,z-.19]);
  }
 }
 return finish();
}

export function footprint(){
 const {face,finish}=model();
 for(const i of [-1,1]){
  face(white,[0,.04,-3],[i*17,.04,6],[i*17,.04,7.8],[0,.04,4]);
  face(white,[0,.04,-18],[i*1.95,.04,-14],[i*1.95,.04,12],[0,.04,17]);
 }
 return finish();
}

// Normalised equipment parking outline, open toward the aircraft.
export function equipmentBay(){
 const {face,finish}=model();
 for(const side of [-1,1]){
  const x=side*1.38;
  face(white,[x,0,0],[x+side*.11,0,0],[x+side*.11,0,1],[x,0,1]);
 }
 face(yellow,[-1.48,0,.98],[1.48,0,.98],[1.48,0,1],[-1.48,0,1]);
 return finish();
}

// Rear-facing emissive pixels, shared across all LODs. M and W need
// two extra columns to keep the diagonals distinct at taxi distance.
export function followPanel(){
 const {face,finish}=model();
 const wide={W:[17,17,21,21,10],M:[17,27,21,17,17]};
 for(const [row,word] of ['FOLLOW','ME'].entries()){
  const pitch=row?.13:.096;
  let left=-(word.length*4+1)*pitch/2;
  for(const ch of word){
   const pixels=wide[ch]??glyphs[ch],width=wide[ch]?5:3;
   for(let j=0;j<5;j++)for(let k=0;k<width;k++){
    if(!(Number(pixels[j])&(1<<(width-1-k))))continue;
    const x=left+k*pitch,y=3.11-row*.72-j*.127;
    face(white,[x,y,5.04],[x,y-.128,5.04],[x+pitch,y-.128,5.04],[x+pitch,y,5.04]);
   }
   left+=(width+1)*pitch;
  }
 }
 return finish();
}
