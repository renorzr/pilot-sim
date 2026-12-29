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

function floorBands(b){
 if(b.height<30||b.kind==='industrial'||b.style==='works'||b.style==='cargo')return 1;
 return Math.min(9,3+Math.floor(b.height/24));
}

// Use actual footprint density, height and use rather than a radial glow
// around an airport. Industrial estates and low village roofs stay sparse.
function mappedLights({facade,lowRise,arterial,local,district,water,glass,warm,limit,street,fieldRange,towers,handover=cityLights.handover}){
 const mounts=Object.fromEntries(Object.entries(cityLights.roads.mounts).map(([kind,[spacing,height]])=>
  [kind,[Math.round(spacing*(height>=7?arterial:local)),height]]));
 return {
  ...cityLights,facade,district,handover,glass,water:{scale:water},fieldRange,
  maxRange:Math.max(district[1],vehicleRange.arterial[1]),
  transmission:true,fadeFacade:true,
  vehicles:{...vehicleRange,excludeWater:true},
  roads:{...cityLights.roads,mounts,strides:[2,3,6],distantWeight:street},
  windows:{
   ...cityLights.windows,candidates:1200,limit,perimeter:true,warm,towers,
   color(b,seed){
    const office=b.kind==='commercial'||b.style==='office';
    return (seed>>>16)%100<warm-(office?28:0)?[1,.69,.39]:[.58,.78,1];
   },
   probability(b){
    if(b.kind==='industrial'||b.style==='cargo'||b.style==='works')return 5;
    if(b.height>=100)return 100;
    if(b.kind==='commercial'||b.style==='office'||b.height>=30)return 78;
    return lowRise;
   },
   spread(b,x,z,x1,z1){
    const dx=x1-x,dz=z1-z;
    const suites=floorBands(b);
    return {dx,dz,suites};
   },
   elevation(b,seed,n,suites=floorBands(b)){
    // One floor in each vertical band. Keep the same floor when a mesh changes.
    const floors=Math.max(1,Math.floor(b.height*.8/3.2));
    return b.topY-2-3.2*Math.floor((n+(seed>>>8)%100/100)*floors/suites);
   },
  },
 };
}

// warm is the percentage of warm residential windows. Keep the original
// airfield and vehicle cutoffs independent of the longer street horizon.
export const nightProfiles={
 daxing:mappedLights({facade:[.22,.04,.4],lowRise:10,arterial:1.08,local:1.45,water:.08,glass:0x997043,
  district:[14500,23500],warm:76,limit:280,street:.46,fieldRange:16500}),
 xiaoshan:mappedLights({facade:[.3,.05,.48],lowRise:19,arterial:1,local:1.18,water:.13,glass:0x587b96,
  district:[15500,26000],warm:63,limit:340,street:.5,fieldRange:18000}),
 shuangliu:mappedLights({facade:[.32,.06,.46],lowRise:17,arterial:.94,local:1.22,water:.09,glass:0x927154,
  district:[15000,25000],warm:71,limit:360,street:.5,fieldRange:16500}),
 changi:mappedLights({facade:[.38,.07,.55],lowRise:23,arterial:.92,local:.95,water:.17,glass:0x447c87,
  district:[16500,26500],warm:58,limit:380,street:.51,fieldRange:19500}),
 kansai:mappedLights({facade:[.29,.05,.44],lowRise:16,arterial:.96,local:1.12,water:.16,glass:0x5f7791,
  district:[17500,28000],warm:65,limit:320,street:.52,fieldRange:21000}),
 newYork:mappedLights({facade:[.33,.06,.58],lowRise:18,arterial:.9,local:1.08,water:.14,glass:0x987852,
  district:[18500,28500],warm:74,limit:400,street:.54,fieldRange:24000,
  handover:[450,1850],towers:{minHeight:100,reserve:240}}),
 shanghai:mappedLights({facade:[.35,.06,.54],lowRise:24,arterial:.92,local:1.12,water:.09,
  district:[18000,28500],warm:61,limit:440,street:.56,fieldRange:16500}),
 hongkong:mappedLights({facade:[.4,.05,.57],lowRise:18,arterial:.93,local:1.05,water:.14,
  district:[16500,27000],warm:56,limit:480,street:.52,fieldRange:19500}),
};
