import * as T from 'three';

// One texel per chart metre. Pack only touched tiles into the texture.
// The extra texel on every side lets hardware bilinear filtering cross
// a tile edge without sampling an unrelated neighbour in the atlas.
const side=128,pitch=side+2,columns=16;
export function trailMask(field,fields){
 const [left,right,start,end]=field.bounds;
 const w=fields?columns*pitch:right-left;
 const trail={value:null},dirty=new Map(),changed=[];
 function allocate(h){
  const bytes=new Uint8Array(4*w*h);
  if(trail.value){
   bytes.set(trail.value.image.data);
   trail.value.dispose();
  }
  const map=trail.value=new T.DataTexture(bytes,w,h);
  map.minFilter=map.magFilter=T.LinearFilter;
  map.onUpdate=()=>{map.onUpdate=null;};
  map.needsUpdate=true;
 }
 allocate(fields?4*pitch:end-start);
 const origin=new T.Vector2(left,start);
 let pages,used=0;
 if(fields){
  const bounds=fields.plots.map(p=>p.bounds);
  origin.set(Math.min(...bounds.map(b=>b[0]))-1,Math.min(...bounds.map(b=>b[1]))-1);
  const cols=Math.ceil((Math.max(...bounds.map(b=>b[2]))+1-origin.x)/side);
  const rows=Math.ceil((Math.max(...bounds.map(b=>b[3]))+1-origin.y)/side);
  pages=new T.DataTexture(new Uint8Array(4*cols*rows),cols,rows);
  pages.needsUpdate=true;
 }
 function bind(shader){
  shader.uniforms.trail=trail;
  shader.uniforms.trailOrigin={value:origin};
  if(pages)shader.uniforms.trailPages={value:pages};
 }
 const glsl=`
  uniform sampler2D trail;
  uniform vec2 trailOrigin;
  ${pages?'uniform sampler2D trailPages;':''}
  vec2 trailAt(vec2 chartPoint){
   vec2 p=chartPoint-trailOrigin;
   vec2 size=vec2(textureSize(trail,0));
   ${pages?`
    ivec2 tile=ivec2(floor(p/${side}.));
    if(any(lessThan(tile,ivec2(0)))||any(greaterThanEqual(tile,textureSize(trailPages,0))))return vec2(0.);
    vec4 slot=texelFetch(trailPages,tile,0);
    if(slot.a==0.)return vec2(0.);
    p=round(slot.rg*255.)*${pitch}.+1.+mod(p,${side}.);
   `:`
    if(any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,size)))return vec2(0.);
   `}
   return texture2D(trail,p/size).rg;
  }
 `;
 function index(x,y){
  const {data,width}=pages.image;
  const k=4*(Math.floor(y/side)*width+Math.floor(x/side));
  if(!data[k+3]){
   const row=Math.floor(used/columns);
   if(row*pitch>=trail.value.image.height)allocate(2*trail.value.image.height);
   data[k]=used++%columns;data[k+1]=row;data[k+3]=255;
   pages.needsUpdate=true;
  }
  return (data[k+1]*pitch+1+y%side)*w+data[k]*pitch+1+x%side;
 }
 function write(k,r,g){
  const {data}=trail.value.image;
  if(!data[4*k]&&r)changed.push(k);
  data[4*k]=r;data[4*k+1]=g;
  const row=Math.floor(k/w),span=dirty.get(row);
  if(!span)dirty.set(row,[k,k]);
  else{span[0]=Math.min(span[0],k);span[1]=Math.max(span[1],k);}
 }
 function stamp(i,j,strength,scar){
  const x=i-origin.x,y=j-origin.y;
  const k=pages?index(x,y):y*w+x;
  const {data}=trail.value.image;
  const old=data[4*k+1];
  if(strength<=(scar?old:data[4*k]))return false;
  const g=scar?strength:old;
  write(k,255,g);
  if(pages){
   const dx=x%side===0?-1:x%side===side-1?1:0;
   const dy=y%side===0?-1:y%side===side-1?1:0;
   if(dx)write(index(x+dx,y)-dx,255,g);
   if(dy)write(index(x,y+dy)-dy*w,255,g);
   if(dx&&dy)write(index(x+dx,y+dy)-dx-dy*w,255,g);
  }
  return !scar||old<128&&g>=128;
 }
 function clear(){
  for(const k of changed)write(k,0,0);
  changed.length=0;
  if(pages){
   pages.image.data.fill(0);pages.needsUpdate=true;used=0;
  }
 }
 function upload(){
  if(!dirty.size)return;
  const map=trail.value;
  // A resized texture needs the complete prefix on its first upload.
  if(!map.onUpdate)for(const [min,max] of dirty.values())map.addUpdateRange(4*min,4*(max-min+1));
  dirty.clear();map.needsUpdate=true;
 }
 return {bind,glsl,stamp,clear,upload,trail,dispose(){trail.value.dispose();pages?.dispose();}};
}
