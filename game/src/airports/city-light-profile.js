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

// Use actual footprint density, height and use rather than a radial glow
// around an airport. Industrial estates and low village roofs stay sparse.
function mappedLights({facade,lowRise,arterial,local,district,water,glass}){
 const mounts=Object.fromEntries(Object.entries(cityLights.roads.mounts).map(([kind,[spacing,height]])=>
  [kind,[Math.round(spacing*(height>=7?arterial:local)),height]]));
 return {
  ...cityLights,facade,district,glass,water:{scale:water},
  maxRange:Math.max(district[1],vehicleRange.arterial[1]),
  transmission:true,fadeFacade:true,
  vehicles:{...vehicleRange,excludeWater:true},
  roads:{...cityLights.roads,mounts,strides:[2,4,7]},
  windows:{
   ...cityLights.windows,candidates:900,limit:240,
   probability(b){
    if(b.kind==='industrial'||b.style==='cargo'||b.style==='works')return 5;
    if(b.height>=100)return 100;
    if(b.kind==='commercial'||b.style==='office'||b.height>=30)return 65;
    return lowRise;
   },
   spread(b,x,z,x1,z1){
    const dx=x1-x,dz=z1-z;
    const suites=b.height>=30?Math.min(4,1+Math.floor(Math.hypot(dx,dz)/9)):1;
    return {dx,dz,suites};
   },
   elevation:(b,seed,n)=>b.topY-2-3.2*(((seed>>>16)+n*7)%Math.max(1,Math.floor(b.height*.7/3.2))),
  },
 };
}

export const nightProfiles={
 daxing:mappedLights({facade:[.22,.04,.4],lowRise:10,arterial:1.08,local:1.45,district:[9500,16000],water:.08,glass:0x997043}),
 xiaoshan:mappedLights({facade:[.3,.05,.48],lowRise:19,arterial:1,local:1.18,district:[11000,18000],water:.13,glass:0x587b96}),
 shuangliu:mappedLights({facade:[.32,.06,.46],lowRise:17,arterial:.94,local:1.22,district:[9500,15500],water:.09,glass:0x927154}),
 changi:mappedLights({facade:[.38,.07,.55],lowRise:23,arterial:.92,local:.95,district:[12000,19500],water:.17,glass:0x447c87}),
 kansai:mappedLights({facade:[.29,.05,.44],lowRise:16,arterial:.96,local:1.12,district:[12000,21000],water:.16,glass:0x5f7791}),
 newYork:mappedLights({facade:[.33,.06,.58],lowRise:18,arterial:.9,local:1.08,district:[14500,24000],water:.14,glass:0x987852}),
 hongkong:mappedLights({facade:[.4,.05,.57],lowRise:18,arterial:.93,local:1.05,district:[11000,19500],water:.14}),
};
