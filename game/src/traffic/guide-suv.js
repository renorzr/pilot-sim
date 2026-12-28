import {GROUND_LAYERS} from '../airports/ground-layers.js';
import {terrainHeight} from '../terrain/heightfield.js';
import {offset} from './routes.js';

// Local metres from the front bumper, +Z aft. The hatch display sits
// below the glass, entirely inside the existing five-metre route slot.
const length=5,roof=1.78,belt=1.2,hatch=length-.12;
export const guideSUV={
 length,hatch,roof,belt,halfWidth:.98,sill:.27,
 front:.96,rear:3.96,track:1.68,radius:.39,tireWidth:.26,
 windshield:1.32,roofStart:2.08,roofEnd:4.32,roofHalf:.8,
 panel:{width:1.66,bottom:.4,top:belt,front:hatch,rear:length},
 bar:{width:1.16,base:.05,bottom:roof,top:roof+.18,front:2.48,rear:2.8},
 headlamp:{x:.7,y:.88,z:.038,w:.38,h:.13,d:.076},
 tailLamp:{x:.9,y:.93,z:hatch,w:.12,h:.36,d:.08},
};

// Fit the local pavement plane to the four tyre contact points. Use the
// same vertical offsets for drawing and for swept contact on a grade.
export function guideGround(car,airport){
 const {front,rear,track}=guideSUV;
 function height(side,axle){
  const p=offset(car,side*track/2,axle);
  return terrainHeight(p.x,p.z,airport);
 }
 const fl=height(-1,front),fr=height(1,front),rl=height(-1,rear),rr=height(1,rear);
 const dx=(fr-fl+rr-rl)/(2*track),dz=(rl+rr-fl-fr)/(2*(rear-front));
 return {y:(fl+fr)/2-front*dz+GROUND_LAYERS.taxi,dx,dz};
}
