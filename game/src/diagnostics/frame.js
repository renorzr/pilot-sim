import {Box3,Frustum,Matrix4,Vector3} from 'three';
import {aircraftDefinition} from '../aircraft/registry.js';
import {id,number} from './fields.js';

const bounds=new WeakMap();
const clip=new Matrix4(),frustum=new Frustum();

// Pull the frustum into aircraft coordinates. Unlike projecting the origin,
// this also detects a wing or tail entering the shot, including near-plane cuts.
export function displayedFrame(camera,group,rig,canvas,s,shot){
 const model=aircraftDefinition(s);
 if(!bounds.has(model))bounds.set(model,new Box3().setFromPoints(model.geometry.silhouette.map(p=>new Vector3(...p))));
 const box=bounds.get(model);
 clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(group.matrixWorld);
 const inFrame=frustum.setFromProjectionMatrix(clip).intersectsBox(box);
 const actual=rig.replayShot;
 return {
  airport:id(s.airportId),clip:number(shot.index),elapsed:number(shot.elapsed),recordedTime:number(s.time),
  template:id(actual?.template),part:id(actual?.part),phase:id(actual?.phase),
  fallback:!!actual?.fallback,adjusted:!!rig.adjusted,
  viewport:[canvas.width,canvas.height],position:camera.position.toArray(),orientation:camera.quaternion.toArray(),
  projection:camera.projectionMatrix.toArray(),
  aircraft:{position:group.position.toArray(),orientation:group.quaternion.toArray(),
   bounds:[box.min.toArray(),box.max.toArray()],visible:!!group.visible,inFrame,occlusion:'unknown'},
 };
}
