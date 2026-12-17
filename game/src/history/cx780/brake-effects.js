import {cx780Heat} from './profile.js';
import {sampleWeather} from '../../sim/weather.js';

const unit=x=>Math.min(1,Math.max(0,x));
export function brakeAppearance(t){
 const heat=unit((t-cx780Heat.rescue)/(cx780Heat.fire-cx780Heat.rescue));
 const burning=t>=cx780Heat.fire;
 return {
  glow:unit((t-340)/(cx780Heat.fire-340))**1.35,
  smoke:burning ? .72+.28*unit((t-cx780Heat.fire)/100) : t>=cx780Heat.rescue ? .08+.22*heat : 0,
  burning,
 };
}

// Contacts are in airframe coordinates. Pair by side and longitudinal
// position, never by the order of the tyre meshes in the GLB.
export function brakeMounts(definition){
 const contacts=definition.geometry.contacts.main;
 return contacts.map(p=>{
  const side=contacts.filter(q=>q.x*p.x>0);
  const mean=k=>side.reduce((v,q)=>v+q[k],0)/side.length;
  const node=p.x<0?'MainWheels_L':'MainWheels_R';
  const axle=definition.visual.rig.wheels.find(w=>w.node===node).spinAxles
   .find(a=>Math.abs(a.z-(p.z-mean('z')))<.001);
  const x=p.x-mean('x');
  // The authored tyre is 32 cm wide. The stack faces the axle centre.
  return {node,x,y:axle.y,z:axle.z,disc:x-Math.sign(x)*.168};
 });
}

// Camera-facing quads share one draw. Evaluate finite-lived particles from
// the sample clock so a seek needs neither a warm-up nor an emission queue.
const vertexShader=`
 attribute vec4 puff;
 varying vec2 v;
 varying vec2 style;
 void main(){
  v=uv*2.-1.;
  style=puff.zw;
  vec4 center=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
  center.xy+=position.xy*puff.xy;
  gl_Position=projectionMatrix*center;
 }`;
const fragmentShader=`
 varying vec2 v;
 varying vec2 style;
 void main(){
  float seed=mod(style.y,1000.);
  float r=length(v);
  float noise=sin(7.*v.x+seed)*cos(6.*v.y-seed)+.5*sin(14.*v.y+8.*v.x+seed);
  if(style.x>0.){
   float a=1.-smoothstep(.05,1.,r+.09*noise);
   gl_FragColor=vec4(mix(vec3(.34,.33,.32),vec3(.034,.031,.029),step(1000.,style.y)),a*a*style.x);
  }else{
   float h=v.y*.5+.5;
   float d=abs(v.x+.19*sin(h*6.+seed)*h)+h*.75+.09*noise;
   float a=(1.-smoothstep(.53,1.,d))*smoothstep(0.,.18,h)*(1.-smoothstep(.6,1.,h));
   gl_FragColor=vec4(mix(vec3(1.,.67,.08),vec3(1.,.055,.003),smoothstep(.1,.76,d)),a*-style.x);
  }
  #include <colorspace_fragment>
 }`;

export function createBrakeEffects(T,group,get,definition){
 // Vertex colours keep the hot friction band inside a dark, slotted lip.
 const ring=new T.RingGeometry(.119,.329,96,10);
 const colors=[],color=new T.Color();
 for(let r=0;r<=10;r++)for(let j=0;j<=96;j++){
  const slot=r>6&&j%4===0;
  const strength=slot ? .04 : [.015,.14,.44,.74,.99,.92,.66,.51,.32,.08,0][r];
  color.setRGB(strength,.019*strength**2,.002*strength);
  colors.push(color.r,color.g,color.b);
 }
 ring.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const hubs=brakeMounts(definition).map(({node,disc,y,z,x})=>{
  const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide});
  const hub=new T.Mesh(ring,material);
  hub.rotation.y=Math.PI/2;
  hub.position.set(disc,y,z);
  get(node).add(hub);
  // A recessed second ring is visible through the outboard hub opening.
  const rim=new T.Mesh(ring,material);
  rim.position.set(x+Math.sign(x)*.162,y,z);
  rim.rotation.y=Math.PI/2;
  rim.scale.setScalar(.83);
  get(node).add(rim);
  return {hub,rim};
 });
 const count=24,capacity=hubs.length*(count+4);
 const plane=new T.PlaneGeometry(),style=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
 plane.setAttribute('puff',style);
 const cloud=new T.InstancedMesh(plane,new T.ShaderMaterial({vertexShader,fragmentShader,transparent:true,depthWrite:false}),capacity);
 cloud.frustumCulled=false;
 cloud.renderOrder=2;
 group.add(cloud);
 const inverse=new T.Matrix4(),matrix=new T.Matrix4(),origin=new T.Vector3(),point=new T.Vector3();
 let elapsed=0,lastStop=null;
 function update(s,dt,replay){
  const wheels=s.cx780?.wheels;
  const stopped=!replay&&s.result?.thermalOutcome;
  if(!stopped||lastStop!==s.result)elapsed=0;
  else elapsed+=dt;
  lastStop=stopped?s.result:null;
  const time=s.time+elapsed;
  const wind=s.airData?.wind??(s.weather?sampleWeather(s.weather,s,s.time).wind:{x:0,z:0});
  const vx=s.velocity?.x??0,vz=s.velocity?.z??0;
  const speed=Math.hypot(vx,vz);
  inverse.copy(group.matrixWorld).invert();
  cloud.count=0;
  function emit(dx,dy,dz,width,height,alpha,seed){
   point.set(dx,dy,dz).add(origin).applyMatrix4(inverse);
   cloud.setMatrixAt(cloud.count,matrix.makeTranslation(point.x,point.y,point.z));
   style.setXYZW(cloud.count++,width,height,alpha,seed);
  }
  hubs.forEach(({hub,rim},i)=>{
   const {glow,smoke,burning}=brakeAppearance(wheels?.[i]?.temperature??25);
   hub.visible=rim.visible=glow>0&&s.gearPosition>.02;
   if(!hub.visible)return;
   hub.material.opacity=glow*.93;
   if(!smoke)return;
   hub.getWorldPosition(origin);
   const life=2.9/(1+speed*.038);
   for(let j=0;j<count;j++){
    const phase=(time/2.9+(j+i*.618)/count)%1,age=phase*life;
    const seed=i*37+j*13.73,spread=phase*(burning ? .65 : .39);
    // Integrated slip as the puff loses the hub's initial ground velocity.
    const drift=age-.24*(1-Math.exp(-age/.24));
    const size=.38+Math.sqrt(phase)*(burning?2.8:1.6);
    emit((wind.x*.29-vx)*drift+spread*Math.sin(seed+age),
     .15+age*(burning?2.25:1.45)+spread*Math.cos(seed),
     (wind.z*.29-vz)*drift+spread*Math.sin(seed*3),
     size,size*1.2,smoke*.86*(1-phase)**1.1,seed+age+(burning?1000:0));
   }
   if(burning)for(let j=0;j<4;j++){
    const seed=i*23+j*5.32+time*(9+j);
    const height=.78+.39*Math.sin(seed)+.23*Math.sin(seed*1.7)+j*.15;
    emit(.07*Math.sin(seed),.08+height*.4,.135*(j-1.5),.39,height,-.96,seed);
   }
  });
  cloud.visible=cloud.count>0;
  if(cloud.visible)cloud.instanceMatrix.needsUpdate=style.needsUpdate=true;
  return cloud.visible&&!!stopped;
 }
 return {update,dispose(){
  hubs.forEach(({hub,rim})=>{hub.material.dispose();hub.removeFromParent();rim.removeFromParent();});
  ring.dispose();cloud.removeFromParent();cloud.dispose();plane.dispose();cloud.material.dispose();
 }};
}
