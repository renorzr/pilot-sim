// Offline only. NODE_PATH points at the authoring installation.
const {createCanvas}=require('@napi-rs/canvas'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
const uv=require('../assets/aircraft/737-300-uv1.json');
const dir='assets/aircraft/liveries/taca-n75356/v2',textures={};
fs.mkdirSync('public/'+dir,{recursive:true});
const glyphs={T:'11111001000010000100001000010000100',A:'01110110111000111111111111000110001',C:'01111110001000010000100001100001111',N:'10001110011100110101100111001110001',7:'11111000010001000100010000100001000',5:'11111100001000011110000010000111110',3:'11110000010000101110000010000111110',6:'01110100001000011110100011000101110'};
function render(size){
 const canvas=createCanvas(size,size),c=canvas.getContext('2d'),navy='#152958',red='#a61d29',gold='#efb126',white='#fafafa';
 c.scale(size/2048,size/2048);
 function rect(color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h);}
 function poly(color,...pts){c.fillStyle=color;c.beginPath();for(const p of pts)c.lineTo(...p);c.closePath();c.fill();}
 function label(str,x,y,a,w,h){
  c.save();c.translate(x,y);c.rotate(a);c.scale(w,h);
  for(const ch of str){[...glyphs[ch]].forEach((bit,j)=>{if(bit==='1')rect(white,j%5,Math.floor(j/5),1.02,1.02);});c.translate(6,0);}
  c.restore();
 }
 rect(white,0,0,2048,2048);
 for(const s of [1,-1]){
  c.save();c.translate(uv.centerX,uv.centerY+(s<0?uv.sideHeight:0));c.scale(s,1);
  rect('#c2c8d0',-1024,31,2048,250);
  for(const [i,color]of [gold,red,navy].entries()){
   const x=673-30*i,y=38-i*14;
   c.fillStyle=color;c.beginPath();c.moveTo(-1024,y);c.lineTo(x,y);c.quadraticCurveTo(x+65,y,x+98,y-53);c.lineTo(1190-40*i,-600);c.lineTo(470,-600);c.lineTo(x-45,y-45);c.lineTo(x-65,-6);c.lineTo(-1024,-6);c.fill();
  }
  for(let x=-676;x<616;x+=22){
   if(Math.abs(x+60)<19)continue;
   c.beginPath();c.roundRect(x,-27,13,17,5);c.fillStyle='#24324a';c.fill();c.strokeStyle='#a0acb7';c.lineWidth=2;c.stroke();
  }
  for(const x of [-760,-71,654]){
   c.beginPath();c.roundRect(x,x===-71?-34:-67,x===-71?34:44,x===-71?60:115,7);
   c.strokeStyle='#929ca9';c.lineWidth=2;c.stroke();rect('#9da3aa',x+9,-1,14,3);
  }
  rect(navy,490,-67,46,25);rect(white,490,-59,46,9);
  poly(red,[-674,-57],[-635,-77],[-503,-74],[-554,-60],[-490,-42],[-622,-44]);
  poly(gold,[-662,-65],[-612,-65],[-575,-76],[-589,-59],[-564,-45],[-617,-55],[-667,-55]);
  for(let j=0;j<3;j++)poly(navy,[-551,-76+12*j],[-377+38*j,-76+12*j],[-532,-68+12*j]);
  c.scale(s,1);
  label('TACA',s===1?780:-950,s===1?-214:-426,-s*.895,11.8,7);
  label('N75356',s*531-42,-4,0,2.35,1.85);
  c.restore();
 }
 const path=dir+'/paint-'+size+'.ktx2';
 fs.writeFileSync('qa/atlas.png',canvas.toBuffer('image/png'));
 execFileSync(require('path').resolve(require.resolve('basisu'),'../bin/linux/x64/basisu'),['-ktx2','-mipmap','-no_multithreading','-comp_level','1','-q','200','-file','qa/atlas.png','-output_file','public/'+path]);
 const bytes=fs.readFileSync('public/'+path);
 textures[size]={path,width:size,height:size,bytes:bytes.length,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex')};
}
for(const size of [2048,4096])render(size);
const source='game/src/aircraft/737-300-livery-manifest.json';
const catalog=JSON.parse(fs.readFileSync(source,'utf8')),entry=catalog.liveries['taca-n75356'];
const original=entry.versions?.[1]??entry;
if(catalog.uvLayout!==uv.version||original.revision!==1)throw Error('Missing v1 TACA atlas');
const current={name:entry.name,revision:2,textures};
catalog.liveries['taca-n75356']={name:entry.name,revision:2,versions:{1:original,2:current}};
for(const path of [source,'public/assets/aircraft/liveries/737-300-manifest.json'])
 fs.writeFileSync(path,JSON.stringify(catalog,null,2)+'\n');
