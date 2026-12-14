const limitsKt=[350,240,205,185,177];
export const cx780FlapLimit=(_state,index)=>limitsKt[index];

// Runway-local coordinates: negative x is the sea side of historical 07L.
export const cx780Entry=Object.freeze({
 x:-1900,z:10800,heightM:570,iasKt:218,headingOffsetDeg:22,verticalSpeed:-5.8,
});

export const cx780Heat=Object.freeze({rescue:420,fire:950});

// Reported tower wind versus onboard touchdown wind, through the historical
// 07L frame. The seeded timing and position approximate the observed variation.
export const cx780Winds={touchdown:{speedKt:14,directionDeg:143},tower:{speedKt:13,directionDeg:150}};
export const cx780ApproachWeather={
 id:'cx780-07l',seed:780,triggerZ:11000,duration:150,fadeIn:8,fadeOut:25,
 horizontalLimit:1.1,verticalLimit:0,gust:{amplitude:0,period:25},
 fields:[{x:-150,z:4800,radiusX:2900,radiusZ:4350,bottom:15,base:70,ceiling:440,top:680,modulation:.45}],
};
