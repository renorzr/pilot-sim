// Simulator thresholds and applicability, see docs/CONFIGURATION-ALERTS.md.
// The 737 variants share warning logic but have different detent tables.
const mode4={floorFt:30,gearFt:500,gearKt:190,flapsFt:245};
const airbus={...mode4,takeoffLever:.85,gearWarningFt:750};
export const warningProfiles=Object.freeze({
 a320:Object.freeze({...airbus,flapsKt:160,gearConf:3,lowPower:.65}),
 a330:Object.freeze({...airbus,flapsKt:159,gearConf:2,lowPower:.1,belowTakeoff:2,fullOverride:true}),
 b747:Object.freeze({...airbus,flapsKt:160,gearConf:3,belowTakeoff:3}),
 a380:Object.freeze({...airbus,flapsKt:160,gearConf:3,belowTakeoff:3}),
 classic:Object.freeze({...mode4,flapsKt:159,takeoffLever:.85,idleLever:.125,reducedLever:.375}),
});
