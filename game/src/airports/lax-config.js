import {cityLights} from './city-light-profile.js';

export const laxSource={
 sourceAirportId:'lax',
 // The pier supplies the bridge, front walk and parking deck at their own grades.
 replacedRoads:{'2:-3':['way/181418934','way/443668574','way/196182506','way/43050694','way/43050693']},
 buildingManifestPath:'assets/cities/lax/buildings-v2.json',
 imageryManifestPath:'assets/cities/lax/imagery-lod.json',
 woodlandSourcePath:'assets/cities/lax/woodlands-v1.json',
 trafficManifestPath:'assets/cities/lax/traffic-v1.json',
 regionalTrafficManifestPath:'assets/cities/lax/traffic-region-v1.json',
};

const office=b=>b.kind==='commercial'||b.height>=24;
const landmarks={
 wilshire:[26000,39000],bank:[25000,38000],aon:[23000,35000],gas:[22000,34000],
 venue:[6500,13500],
};
export const laxNight={
 ...cityLights,landmarks,
 maxRange:Math.max(...Object.values(landmarks).map(range=>range[1])),clipMargin:3000,
 district:[17500,28500],handover:[850,2850],transmission:true,fadeFacade:true,
 water:{scale:.27,glow:0x091829},
 vehicles:{...cityLights.vehicles,visibilityFactor:.88,excludeWater:true},
 roads:{...cityLights.roads,strides:[2,3,6],distantWeight:.58},
 windows:{
  batchSize:6000,limit:192,candidates:900,minHeight:4,
  probability:b=>office(b)?76:b.kind==='industrial'?8:11,
  // Preserve the established distant light field, including its cross-axis
  // scatter. These points are district proxies, not near-facade coordinates.
  spread(b,x0,z0,x1,z1){
   const dx=x1-x0,dz=z1-x0;
   const suites=office(b)?Math.min(5,1+Math.floor((Math.hypot(dx,dz)+b.height)/18)):1;
   return {dx,dz,suites};
  },
  elevation:(b,seed,n)=>b.topY-1.8-3.2*(((seed>>>16)+n*7)%Math.max(1,Math.floor(b.height*.64/3.2))),
  color:(b,seed)=>office(b)?(seed&1?[1,.74,.42]:[.52,.76,1]):[.35,.19,.08],
 },
};
