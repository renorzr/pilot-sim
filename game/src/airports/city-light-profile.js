// Distances in metres. Static lamps and moving traffic have separate budgets.
export const vehicleRange={local:[7000,10000],arterial:[10000,16500],stride:8};
export const cityLights={
 maxRange:16500,clipMargin:0,
 district:[10500,16500],handover:[650,2450],prefetch:1500,eviction:3000,
 vehicles:vehicleRange,
 facade:[.31,.06,.45], // home, industrial, commercial
 windows:{
  batchSize:8000,limit:160,minHeight:6,
  probability:b=>b.kind==='industrial'?6:b.height>30?48:25,
  elevation:(b,seed)=>b.topY-Math.min(b.height*.4,2+(seed>>>16)%8),
  color:(_,seed)=>seed&1?[1,.76,.53]:[.63,.81,1],
 },
 roads:{
  // Spacing along centreline and height above deck.
  mounts:{
   motorway:[48,11],trunk:[44,10],primary:[40,9],secondary:[38,8],tertiary:[42,7],
   residential:[65,6],unclassified:[65,6],living_street:[75,5],service:[85,5],
  },
  major:[1550,5100],minor:[800,2550],
  distantWeight:.42,regionalLimit:540,coreLimit:3600,probability:[.22,.12],
 },
 water:{scale:.09},
};

export const glslRange=range=>range.map(n=>Number.isInteger(n)?n+'.':String(n)).join(',');
