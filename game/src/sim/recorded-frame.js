import {migrateHongkongFrame,runwayOf} from '../airports/registry.js';
import {createWeather} from './weather.js';

// Only call on a private snapshot after decoding its optional channels.
// Never run live mission initializers or restart recorded weather here.
export function readRecordedFrame(s){
 migrateHongkongFrame(s);
 const runway=runwayOf(s),w=s.weather??{};
 s.runwayId=runway.id;
 const defaults=createWeather({referenceHeading:runway.heading,wind:{directionDeg:runway.heading}});
 s.weather={...defaults,...w,wind:{...defaults.wind,...w.wind},gust:{...defaults.gust,...w.gust}};
 return s;
}
