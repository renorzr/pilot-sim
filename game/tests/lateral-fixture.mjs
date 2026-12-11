import {createFlight,setDetent,FT,KT} from '../src/flight.js';
import {refreshAirData} from '../src/sim/aerodynamics.js';
import {navigationTurn} from '../src/missions/navigation-turns.js';
// Isolated initial conditions, never completed-flight or browser evidence.
export function lateralFixture({model='a320',angle=90,speed=220,wind=0,flyOver=false,turn=null,offset=0}={}){
 const s=createFlight(null,{levelId:'sha-pvg',aircraft:{model}}),rad=angle*Math.PI/180,b={x:0,z:-180000,alt:5000,name:'turn',flyOver},c={x:200000*Math.sin(rad),z:b.z-200000*Math.cos(rad),alt:5000,name:'end',turn};
 delete s.ground;Object.assign(s,{airborne:true,landed:false,mode:'enroute',phase:'enroute',autoPilot:true,autoThrust:true,x:offset,z:0,y:2.8+5000/FT,pitch:.04,yaw:0,roll:0,velocity:{x:0,y:0,z:-speed/KT},gear:false,gearPosition:0,flaps:0,flapPosition:0,selectedAltitude:5000,speedMode:'selected',selectedSpeed:speed,lateralControl:null});
 s.weather.wind={speedKt:wind,directionDeg:s.weather.referenceHeading-90,vertical:0};s.weather.gust.amplitude=0;s.engines.forEach(e=>{e.status='running';e.spool=.8;e.n1=80;});setDetent(s,'CL');
 s.airline.phase='arrival';s.airline.arrivalReached=true;s.airline.navigation={kind:'arrival',origin:{x:0,z:0,alt:5000},index:0,points:[b,c],altitude:5000,elevationFt:0,complete:false};refreshAirData(s);
 const lead=navigationTurn(s,s.airline.navigation).lead;s.z=b.z+Math.max(lead+5000,7000);refreshAirData(s);return s;
}
