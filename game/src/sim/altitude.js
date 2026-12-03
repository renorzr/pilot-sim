import {airportOf,runwayOf} from '../airports/registry.js';
import {FT} from './constants.js';

// Flight worlds use the active runway's elevation as their local vertical
// datum. Remove the aircraft placement offset, then restore that datum for ALT.
// The Hudson event already stores sea-level height without a placement offset.
export const altitudeMSL=s=>s.y-(airportOf(s).event?0:runwayOf(s).ground)+airportOf(s).elevationM;
export const altitudeMSLFt=s=>altitudeMSL(s)*FT;

// Normal guidance targets remain relative to the airport internally. Historical
// return scenarios author their selected targets directly in MSL feet.
export const selectedAltitudeMSLFt=s=>s.selectedAltitude+(s.qf32||s.sichuan?0:airportOf(s).elevationM*FT);
