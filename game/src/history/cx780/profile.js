const limitsKt=[350,240,205,185,177];
export const cx780FlapLimit=(_state,index)=>limitsKt[index];

// Runway-local coordinates: negative x is the sea side of historical 07L.
export const cx780Entry=Object.freeze({
 x:-1900,z:10800,heightM:570,iasKt:218,headingOffsetDeg:22,verticalSpeed:-5.8,
});

export const cx780Heat=Object.freeze({rescue:420,fire:950});
