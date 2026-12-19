// Published INITIAL segments only. Coordinates are WGS84; all restrictions
// below are MSL feet. See docs/DEPARTURES.md for source editions and cutoffs.
// A simulator radar vector is explicitly marked; its endpoint is not a fix.
const m=value=>value/0.3048;
const fix=(id,latitude,longitude,extra={})=>({kind:'fix',id,name:id,latitude,longitude,...extra});
export const altitude=(headingMag,variation,altitudeMSL,extra={})=>({kind:'altitude',name:'按航向爬升',headingMag,headingTrue:headingMag+variation,altitudeMSL,...extra});
export const vector=(headingMag,variation,distance,extra={})=>({kind:'vector',name:'雷达引导',headingMag,headingTrue:headingMag+variation,distance,simulated:true,...extra});
export const DEPARTURE_SOURCES=Object.freeze({
 hongqiao:{edition:'CAAC AIP 2024-08-01 EFF2409041600 archived original, initial segment',url:'https://yinlei.org/x-plane10/web/doc/ZSSS.pdf'},
 pudong:{edition:'CAAC AIP archived original, RWY17R transition PD301',url:'https://yinlei.org/x-plane10/web/doc/ZSPD.pdf'},
 shuangliu:{edition:'CAAC AIP effective 2026-04-15 1600Z (archived original)',url:'https://chart.wuhanqing.cn/Terminal/ZUUU-成都双流/ZUUU-0C-1-DATABASE%20CODING%20TABLE.pdf'},
 lga:{edition:'FAA AIRAC 2612',url:'https://aeronav.faa.gov/d-tpp/2612/00289LAGUARDIA_C.PDF'},
 lax:{edition:'FAA AIRAC 2611',url:'https://aeronav.faa.gov/d-tpp/2611/00237ORCKA_C.PDF',coordinates:'https://aeronav.faa.gov/upload_313-d/cifp/CIFP_261029.zip'},
 jfk:{edition:'FAA AIRAC 2611',url:'https://aeronav.faa.gov/d-tpp/2611/00610KENNEDY_C.PDF'},
 changi:{edition:'CAAS AIP 2026-09-03; chart 2024-10-31',url:'https://aim-sg.caas.gov.sg/aim-content/uploads/aip/17-SEP-2026/AIP/2026-09-03-000000/pdf/SG-AD-2-WSSS-AD-2-WSSS-SID-11-to-11.1.pdf'},
 kansai:{edition:'AIP Japan, SID effective 2025-03-20 (archived original)',url:'https://nagodede.github.io/aip/japan/documents/RJBB_full.pdf#page=65'},
 daxing:{edition:'CAAC AIP effective 2025-04-16 1600Z (archived original)',url:'https://chart.wuhanqing.cn/Terminal/ZBAD-北京大兴/ZBAD-0W-1-WAYPOINT%20LIST.pdf'},
 xiaoshan:{edition:'CAAC AIP effective 2025-10-29 1600Z (archived original)',url:'https://chart.wuhanqing.cn/Terminal/ZSHC-杭州萧山/ZSHC-0C-2-DATABASE%20CODING%20TABLE.pdf'},
});

const hc=[
 altitude(69,-5.7,m(150)),
 fix('HC503',30+13/60+43/3600,120+34/60+25/3600,{minMSL:m(500),turn:'right'}),
];
const ad=[
 fix('AD450',39+25/60+30.2/3600,116+24/60+36.6/3600),
 fix('AD451',39+20/60+29.6/3600,116+25/60+24/3600,{minMSL:m(600)}),
];

// First matching sector wins. Strict limits and inclusive lower bounds
// reproduce the chart selection at the exact course boundaries.
export const procedures={
 hongqiao:{'18R':[{id:'SS301-initial',name:'18R · SS301 初始离场',clearanceMSL:m(900),legs:[fix('SS301',31+1/60+52/3600,121+20/60+29/3600),fix('SS211',30+55/60+19/3600,121+21/60+42/3600,{minMSL:m(900),turn:'left'})]}]},
 pudong:{'17R':[{id:'PD301-initial',name:'17R · PD301 初始离场',clearanceMSL:m(900),legs:[fix('PD301',30+59/60+44/3600,121+50/60+36/3600),fix('XSY',30+55.9/60,121+52.4/60,{minMSL:m(900)})]}]},
 shuangliu:{'02R':[{id:'BOKR9W-initial',name:'02R · UU463 初始离场',clearanceMSL:m(1500),legs:[
   fix('UU463',30+33/60+7.7/3600,103+57/60+6.7/3600,{flyOver:true}),
   altitude(39,-2.2,m(750)),
   fix('UU412',30+38/60+24/3600,104+12/60+13.6/3600,{flyOver:true,turn:'right'}),
   fix('UU413',30+55/60+53.8/3600,104+17/60+27.9/3600,{turn:'left',handoffDistance:6000}),
  ]}]},
 lax:{'25R':[{id:'DOCKR',name:'25R · DOCKR 初始离场',legs:[
   altitude(251,12,640),
   fix('DOCKR',33+55/60+54.64/3600,-(118+27/60+29.17/3600),{maxMSL:3000,flyOver:true}),
   // ORCKA's published heading; duration/distance of radar guidance is a game clearance.
   vector(236,12,7000,{turn:'left'}),
  ]}]},
 lga:{'04':[{id:'LGA7-Bronx-initial',name:'04 · LAGUARDIA SEVEN Bronx 初始离场',clearanceMSL:5000,legs:[
   altitude(44,-12.6,500),
   vector(360,-12.6,14000,{name:'Bronx Climb · 雷达引导',turn:'left'}),
  ]}]},
 jfk:{'22R':[{id:'JFK5-initial',name:'22R · KENNEDY FIVE 初始离场',clearanceMSL:5000,legs:[
   vector(224,-13,12000,{name:'起飞后保持航向'}),
   vector(270,-13,8000,{turn:'right'}),
  ]}]},
 changi:{'02L':[{id:'MOLVO-ATRUM',name:'02L · MOLVO 初始离场',speedLimit:230,legs:[
   fix('MOLVO',1+29/60+55/3600,104+2/60+27/3600,{minMSL:2000}),
   fix('ATRUM',1+32/60+56/3600,104+57/3600,{turn:'left'}),
  ]}]},
 xiaoshan:{'07':[
  {after:60,before:140,id:'HC503-HC502',name:'07 · HC503 初始离场',legs:[...hc,fix('HC502',30+11/60+26/3600,120+42/60+46/3600)]},
  {id:'HC503-HC504',name:'07 · HC503 初始离场',legs:[...hc,fix('HC504',30+8/60+59/3600,120+37/60+13/3600)]},
 ]},
 daxing:{'17L':[
  {before:135,id:'AD451-east',name:'17L · AD450–AD451 初始离场',legs:[...ad,fix('AD456',39+21/60+18.3/3600,116+33/60+58.6/3600,{turn:'left',handoffDistance:6000})]},
  {from:135,before:180,id:'AD451-south',name:'17L · AD450–AD451 初始离场',legs:[...ad,fix('AD452',39+4/60+41.6/3600,116+27/60+52/3600,{handoffDistance:6000})]},
  {id:'AD451-west',name:'17L · AD450–AD451 初始离场',legs:[...ad,fix('AD472',39+12/60+18.1/3600,116+6/60+14.4/3600,{turn:'right',handoffDistance:6000})]},
 ]},
 kansai:{'06R':[
  {after:180,before:250,id:'UPMIN1-initial',name:'06R · UPMIN ONE 初始离场',legs:[
   altitude(59,-8.1,500),
   fix('LELUS',34+24/60+36.6/3600,135+3/60+9.3/3600,{turn:'left'}),
   fix('VEKTA',34+22/60+15.6/3600,134+59/60+51.2/3600),
  ]},
  {id:'B6R11-initial',name:'06R · B6R11 初始离场',legs:[
   altitude(59,-8.1,500),
   fix('B6R10',34+27/60+59.6/3600,135+17/60+46/3600,{flyOver:true}),
   fix('B6R11',34+31/60+40.8/3600,135+18/60+45.1/3600,{minMSL:2500,turn:'left'}),
  ]},
 ]},
};
export const approachOffers={
 pudong:{'16L':[{origin:'hongqiao',joinDistances:{short:14500,standard:18500,extended:24500},altitude:3000,speedLimit:220}]},
};
