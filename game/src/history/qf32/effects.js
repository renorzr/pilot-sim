import * as T from 'three';
import {createEngineSmoke} from '../engine-smoke.js';
import {sampleWeather} from '../../sim/weather.js';
import {breach} from './damage-visual.js';

const rotation=s=>new T.Euler(s.pitch,-s.yaw,-s.roll,'YXZ');
const origin=s=>new T.Vector3().copy(breach).applyEuler(rotation(s)).add(s);

export function createQf32Effects(scene){
 const root=new T.Group();
 root.name='qf32-observation-effects';
 scene.add(root);
 const smoke=createEngineSmoke(root);
 const flash=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{age:{value:0}},
  vertexShader:`varying vec2 vUv;
   void main(){
    vUv=uv;
    vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
    center.xy+=position.xy*vec2(8.,5.);
    gl_Position=projectionMatrix*center;
   }`,
  fragmentShader:`varying vec2 vUv;
   uniform float age;
   void main(){
    vec2 p=vUv*2.-1.;
    float r=length(p)+.09*sin(p.x*18.+age*9.)*cos(p.y*14.);
    vec3 fire=mix(vec3(1.,.95,.65),vec3(1.,.19,.015),smoothstep(.05,.53,r+age*.35));
    gl_FragColor=vec4(fire,(1.-smoothstep(.2,1.,r))*(1.-smoothstep(.18,1.,age)));
   }`,
 }));
 flash.name='qf32-breach-flash';
 flash.renderOrder=1;
 root.add(flash);
 const metal=new T.MeshStandardMaterial({color:0x827770,side:T.DoubleSide});
 const shard=new T.BufferGeometry().setFromPoints([
  new T.Vector3(-.17,0,-.13),new T.Vector3(.24,.07,-.04),new T.Vector3(.09,0,.32),
 ]);
 shard.computeVertexNormals();
 const pieces=Array.from({length:14},(_,i)=>{
  const m=new T.Mesh(shard,metal);
  m.scale.setScalar(.38+(i%5)*.25);
  root.add(m);
  return m;
 });
 return {
  update(s,sampleState){
   const q=s.qf32;
   root.visible=!!q?.triggered;
   if(!root.visible)return;
   const age=s.time-q.triggeredAt,wind=sampleWeather(s.weather,s,s.time).wind;
   const ground=s.landed||!s.airborne;
   const intensity=ground ? .24*Math.min(1,s.speed/18):1;
   const drift=new T.Vector3().copy(wind).sub(s.velocity);
   const point=origin(s);
   flash.visible=age>=0&&age<.32;
   if(flash.visible){
    flash.position.copy(point).addScaledVector(drift,.045*age);
    flash.material.uniforms.age.value=age/.32;
   }
   smoke.update(s,age,{point,burst:!ground,outward:new T.Vector3(-1,0,0).applyEuler(rotation(s)),drift,intensity,ground});
   const launch=age>=0&&age<2.4?(q.launch??sampleState?.(q.triggeredAt)):null;
   pieces.forEach((m,i)=>{
    m.visible=!!launch&&Math.abs(launch.time-q.triggeredAt)<.025;
    if(!m.visible)return;
    const phase=i*2.4+(q.seed%97)*.13;
    const v=new T.Vector3(-10-i*.9,Math.sin(phase)*11,Math.cos(phase)*6).applyEuler(rotation(launch));
    // Linear drag relative to the air. Neither origin nor ejection axes
    // follow subsequent changes in bank, pitch or heading.
    const travel=-Math.expm1(-age*.85)/.85;
    m.position.copy(origin(launch)).addScaledVector(v.add(launch.velocity),travel)
     .addScaledVector(launch.wind??wind,age-travel);
    m.position.y-=9.81*(age-travel)/.85;
    m.rotation.set(age*(i+2),age*7+phase,i+age*3);
   });
  },
  dispose(){flash.geometry.dispose();flash.material.dispose();smoke.dispose();shard.dispose();metal.dispose();root.removeFromParent();},
 };
}
