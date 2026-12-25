import {enterDestination,preserveDeparture} from './arrival-state.js';
import{airportOf,runwayOf}from'../airports/registry.js';
import{FT,RAD,clamp,wrap}from'../sim/constants.js';
import{geoDistance,geoBearing,geoMove,geoTrack,rotateFlightVector,longitudeWrapped}from'./route-geography.js';

// Flight-planning presets, not published ATC clearances. Nearby airports stay
// at their initial terminal clearance; long routes use the existing FL330 cast.
export function routeProfile(origin,destination,distanceKm,departure){
 const short=distanceKm<=180,initialMSL=departure.altitude+airportOf(origin).elevationM*FT;
 return{kind:short?'terminal':'enroute',short,cruiseMSL:short?initialMSL:Math.max(33000,initialMSL),handoffRadius:65000};
}
export function startContinuousRoute(s,arrival,position){
 const a=s.airline,ap=airportOf(s),geo=position??ap.unproject(s.x,s.z),to=airportOf(a.destination),entry=to.unproject(arrival.entry.x,arrival.entry.z),distance=geoDistance(geo,entry);
 preserveDeparture(s);a.continuousStartedAt=s.time;
 a.arrivalAltitudeMSL=arrival.altitude+to.elevationM*FT;
 a.navigation={kind:'enroute',index:0,origin:{x:s.x,z:s.z},geoOrigin:geo,geoTarget:entry,arrivalRadial:arrival.radial,geo:{...geo},distance,travelled:0,remaining:distance,crossTrack:0,complete:false,altitude:s.selectedAltitude,points:[{x:s.x,z:s.z,name:'航路飞行',alt:s.selectedAltitude}],course:geoBearing(geo,entry),elevationFt:ap.elevationM*FT};
 a.phase='enroute';a.continuous=true;updateContinuousNavigation(s);return a.navigation;
}
export function observeContinuousMotion(s,previous){
 const n=s.airline?.navigation;if(n?.kind!=='enroute')return;
 const dx=s.x-previous.x,dz=s.z-previous.z,distance=Math.hypot(dx,dz);if(!distance)return;
 const geo=geoMove(n.geo,runwayOf(s).heading+Math.atan2(dx,-dz)/RAD,distance);geo.longitude=n.geo.longitude+longitudeWrapped(geo.longitude-n.geo.longitude);n.geo=geo;n.travelled+=distance;n.remaining=geoDistance(n.geo,n.geoTarget);
}
export function continuousTarget(s){
 const a=s.airline,n=a.navigation,ap=airportOf(s),to=airportOf(a.destination),distanceToAirport=geoDistance(n.geo,to.data.airport),profile=a.profile;
 const planned=geoTrack(n.geoOrigin,n.geoTarget,n.geo,clamp(s.airData.groundSpeed*25,3000,18000));let bearing=planned.bearing;
 if(a.waitingForArrival&&planned.remaining<10000){const r=geoDistance(n.geo,n.geoTarget);bearing=geoBearing(n.geoTarget,n.geo)+90+clamp((r-8000)/8000,-1,1)*45;}const holding=!!(a.waitingForArrival&&planned.remaining<10000);
 const arrivalMSL=Math.max(to.elevationM*FT+3500,(a.arrivalAltitudeMSL||0)+500),msl=profile.short?Math.max(profile.cruiseMSL,arrivalMSL):Math.min(profile.cruiseMSL,arrivalMSL+Math.max(0,distanceToAirport-50000)*Math.tan(2.5*RAD)*FT),altitude=msl-ap.elevationM*FT,track=wrap((bearing-ap.runway.heading)*RAD),lookahead=clamp(s.airData.groundSpeed*25,3000,18000);
 const cross=holding?Math.max(0,geoDistance(n.geo,n.geoTarget)-10000):planned.cross;
 const origin={x:s.x-Math.sin(track)*1000,z:s.z+Math.cos(track)*1000,alt:altitude},point={x:s.x+Math.sin(track)*lookahead,z:s.z-Math.cos(track)*lookahead,name:holding?'等待进近引导':profile.short?'同城转场':'航路飞行',alt:altitude};
 return{track,tangent:track,curvature:0,altitude,along:planned.along/Math.max(planned.total,1),cross,length:planned.total,distance:planned.remaining,name:point.name,speedLimit:msl<10000?250:null,headingMode:false,mode:'NAV',enroute:true,derived:{altitude,course:(bearing+360)%360,remaining:planned.remaining,distanceToAirport,crossTrack:cross,holding,origin,points:[point]}};
}
export function updateContinuousNavigation(s){
 if(s.airline?.navigation.kind==='enroute')Object.assign(s.airline.navigation,continuousTarget(s).derived);

}
export function continuousArrivalDue(s){const a=s.airline,n=a?.navigation;return n?.kind==='enroute'&&geoDistance(n.geo,airportOf(a.destination).data.airport)<=a.profile.handoffRadius;}
export function continuousCoordinates(s){const n=s.airline?.navigation;return n?.kind==='enroute'?{latitude:n.geo.latitude,longitude:longitudeWrapped(n.geo.longitude)}:airportOf(s).unproject(s.x,s.z);}
// A change of runway tangent frame, not a flight cut. Geography, MSL, body
// attitude, speed, failures and simulation time survive. No entry preset is used.
export function rebaseContinuousArrival(s){
 const a=s.airline,from=airportOf(s),to=airportOf(a.destination),geo=continuousCoordinates(s),position=to.project(geo.longitude,geo.latitude),old={airportId:s.airportId,x:s.x,y:s.y,z:s.z,yaw:s.yaw};
 const {angle,elevationDelta}=enterDestination(s,from,'continuous');
 a.enrouteEvidence={travelled:s.airline.navigation.travelled||0,startedAt:a.continuousStartedAt,finishedAt:s.time,geography:geo};
 Object.assign(s,{x:position.x,z:position.z,y:s.y+elevationDelta,yaw:wrap(s.yaw-angle),selectedHeading:(s.selectedHeading+360)%360});
 s.lateralControl=null;
 s.velocity=rotateFlightVector(s.velocity,angle);if(s.forces)s.forces=rotateFlightVector(s.forces,angle);
 a.frameHandoff={kind:'continuous',at:s.time,from:old,to:{airportId:s.airportId,x:s.x,y:s.y,z:s.z,yaw:s.yaw},angle,geo};
 s.arrival={x:s.x,z:s.z,altitude:(s.y-runwayOf(s).ground)*FT,heading:s.yaw/RAD,requiresPreparation:true};
 return{geo,angle,entry:{x:s.x,z:s.z,altitude:(s.y-runwayOf(s).ground)*FT,yaw:s.yaw}};
}
