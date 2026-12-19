import ground from '../airports/data/runway-ground.json' with {type:'json'};
import {airportOf} from '../airports/registry.js';
import {airportSupportsAircraft} from './aircraft-selection.js';
import {hash} from '../airports/city-cached-assets.js';
import {siteUrl} from '../urls.js';

// The default player route is resident. Other connected stands share the
// same schema, but their full paths need not inflate the flight bundle.
export function parkingOptions(value,model,{arrival=false}={}){
 const airport=airportOf(value),plan=ground.airports[airport.id];
 if(!plan?.stands)return [];
 if(plan.semanticHash!==airport.data.semanticHash)throw Error('Parking layout mismatch');
 return plan.stands.filter(s=>s[arrival?'arrival':'departure']&&airportSupportsAircraft(airport.id,model,s.ref));
}

export async function parkingRoutes(value,model,ref,{arrival=false,signal}={}){
 const airport=airportOf(value);
 const record=parkingOptions(airport,model,{arrival}).find(s=>s.ref===ref);
 if(!record)throw Error('No compatible stand route');
 if(!record.path)return ground.airports[airport.id];
 const response=await fetch(siteUrl(record.path),{signal});
 if(!response.ok)throw Error('Stand route unavailable');
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength!==record.bytes||await hash(bytes)!==record.sha256)throw Error('Stand route checksum mismatch');
 const route=JSON.parse(new TextDecoder().decode(bytes)),selected=arrival?route.arrival:route.departure;
 if(route.semanticHash!==airport.data.semanticHash||selected.airportId!==airport.id||selected.stand.ref!==ref)throw Error('Stand route frame mismatch');
 return route;
}
