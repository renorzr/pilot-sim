import {sampleWeather} from '../../sim/weather.js';
import {aircraftDefinition} from '../../aircraft/registry.js';
import {FT,KT} from '../../sim/constants.js';
import {beamPoint} from '../kai-tak/path.js';
import {updateKaiTakWeather} from '../kai-tak/approach.js';

export function setupPractice(s,options,inbound){
 if(!options||!['igs','turn','final'].includes(options.start))return;
 const {start}=options,k=s.kaiTak;
 const shear=[0,.5,1].includes(options.shear)?options.shear:1;
 s.mission.practice=true;
 s.ci605.practice={start,shear,guide:!!options.guide};
 s.weather.storm.factor=shear;
 if(inbound||start==='igs')return;

 const turn=start==='turn',distance=turn?k.path.turn+370:260;
 const track=turn?k.path.yaw:0;
 s.ci605.shortStart=true;
 const elapsed=turn?120:162;
 s.weather.storm.start=-elapsed;
 s.ci605.story.fuel-=elapsed*2.7;
 Object.assign(s,turn?beamPoint(k.path,distance):{x:0,z:distance});
 const height=15.24+distance*Math.tan(3.1*Math.PI/180);
 s.y=aircraftDefinition(s).airframe.referenceHeight+height;
 s.previousRA=height*FT;
 s.phase='final';
 s.checkpointLabel=turn?'IGS 13 · TURN':'RWY 13 · FINAL';
 updateKaiTakWeather(s,0);
 // Crab into the sampled crosswind at the entry only. The normal flight
 // controller hands over at the visual gate and integrates every later tick.
 const {wind,density}=sampleWeather(s.weather,s,s.time);
 const tas=153/KT/Math.sqrt(density/1.225);
 s.yaw=track-Math.asin((wind.x*Math.cos(track)+wind.z*Math.sin(track))/tas);
 s.verticalSpeed=-.054*(tas+wind.x*Math.sin(track)-wind.z*Math.cos(track));
}
