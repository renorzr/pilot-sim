// Share v1 airframe, UV layout, systems and contact anchors. The v2 mesh
// has split wing joints and glazed windows, so it needs the windowless atlas.
import original from './737-300.json' with {type:'json'};

const degrees=[0,1,2,5,10,15,25,30,40];
const labels=degrees.map(n=>n?String(n):'UP');
const index=name=>labels.indexOf(name);
const joints=['L','R'].flatMap(side=>{
 const move=(part,axis,signal,scale)=>({node:part+'_'+side,property:'position',axis,signal,scale});
 const rotate=(part,signal,scale)=>({node:part+'_'+side,property:'rotation',axis:'x',signal,scale});
 return [
  move('Flap','z','flapTravel',.52),move('Flap','y','flapTravel',-.12),
  rotate('OuterFlap','flapAngle',1),move('OuterFlap','z','flapTravel',.36),move('OuterFlap','y','flapTravel',-.08),
  rotate('Krueger','leadingFlap',-.78),move('Krueger','z','leadingFlap',-.23),
  rotate('Slat','slatFraction',-.36),move('Slat','z','slatFraction',-.31),move('Slat','y','slatFraction',-.13),
 ];
});
const {visual}=original;
export default {
 ...original,version:2,
 defaultAppearance:{...original.defaultAppearance,definitionVersion:2,assetVersion:2,liveryVersion:2},
 visual:{...visual,assetVersions:{2:{...visual.assetVersions[1],path:'assets/aircraft/737-300-v2.glb',liveryVersion:2}},
  rig:{...visual.rig,transforms:[...visual.rig.transforms,...joints]}},
 aerodynamics:{
  ...original.aerodynamics,
  liftZero:[.32,.40,.44,.51,.61,.70,.89,1.08,1.19],
  liftMax:[1.45,1.59,1.63,1.70,1.84,1.95,2.20,2.45,2.57],
  flapDrag:[0,.003,.005,.008,.012,.016,.024,.032,.052],
 },
 flaps:{
  labels,angles:degrees.map(n=>n*Math.PI/180),
  limitsKt:[340,230,230,225,210,195,190,185,158],
  rate:original.flaps.rate,stroke:[0,.4,.6,1,1.5,2,3,4,5],
  leadingFlap:[0,1,1,1,1,1,1,1,1],
  slatFraction:[0,.5,.5,.5,1,1,1,1,1],
  flapTravel:[0,.15,.22,.35,.48,.6,.8,.9,1],
  manualDeparture:true,takeoffConfigurations:['1','5','15'].map(index),
  departureMax:index('5'),approachSteps:['15','25'].map(index),
  landingConfigurations:['15','25','30','40'].map(index),
  allowedLandingConfigurations:['5','15','25','30','40'].map(index),
  defaultLandingConfiguration:index('30'),
  vappKt:[180,175,170,165,160,155,145,140,135],
  managedSpeedKt:[210,190,180,170,160,150,145,140,135],
  managedVappAlways:[],managedVappAtLanding:['5','15','25','30','40'].map(index),
  legacyIndices:original.flaps.labels.map(name=>index(name==='0'?'UP':name)),
 },
};
