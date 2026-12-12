import {aircraftDefinition} from './registry.js';
import {probePosition} from '../sim/water-contact.js';
// Physical tyre/airframe support for definitions that opt into geometry-v1.
// The visual uses this same pose without adding a presentation lift.
export const geometryGroundContact=s=>aircraftDefinition(s).geometry.groundContact==='geometry-v1';
export function wheelSupportHeight(s){
 const c=aircraftDefinition(s).geometry.contacts,pose={x:0,y:0,z:0,pitch:s.pitch,roll:s.roll,yaw:s.yaw};
 return -Math.min(...[...c.main,...c.nose].map(p=>probePosition(pose,p).y));
}
export function wheelSupportVelocity(s){
 const epsilon=.0001;
 return (wheelSupportHeight({aircraft:s.aircraft,pitch:s.pitch+(s.pitchRate??0)*epsilon,roll:s.roll+(s.rollRate??0)*epsilon,yaw:s.yaw})-wheelSupportHeight(s))/epsilon;
}
export function bodyGroundContact(s){
 const c=aircraftDefinition(s).geometry.contacts;
 for(const p of [...(c.body??[]),...c.wing]){const q=probePosition(s,p);if(q.y<=0)return {part:p.id??'wing',...q};}
 return null;
}
