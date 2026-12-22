import {aircraftDefinition} from '../aircraft/registry.js';
import {clamp} from './constants.js';

// Gameplay estimates. Capacity is retained MJ for one ignition-temperature
// rise. A layout must opt into each material, including future pavement.
const surfaces={
 grass:{friction:.29,retention:.85},
 farmland:{friction:.92,retention:.82},
 pavement:{friction:.62,retention:1}
};
const unit=x=>clamp(x,0,1);
const adjacent={left:['belly'],right:['belly'],belly:['left','right']};
function region(anchor){
 return {anchor,temperature:0,impact:0,wear:0,leak:0,fire:0,exposure:0,slip:0,load:0};
}

function contacts(rows,layout,config){
 const groups={};
 for(const {anchor,point,impulse,slip,normalSpeed} of rows){
  if(!anchor||impulse<=0)continue;
  const name=Object.keys(config.zones).find(k=>config.zones[k].includes(anchor.id));
  if(!name)continue;
  const ground=layout.strip.sample?.(point.x,point.z)??layout.strip;
  const surface=surfaces[ground.material],options=layout.scrape[ground.material];
  if(!surface||!options||ground.id==='water'||layout.river?.(point.x,point.z))continue;
  const wet=unit(ground.moisture??options.moisture);
  const g=groups[name]??={impulse:0,work:0,peak:0,impact:0};
  g.impulse+=impulse;
  g.impact=Math.max(g.impact,unit((-normalSpeed-1.4)/4)**2);
  if(slip>.5)g.work+=impulse*slip*surface.friction*surface.retention*(1-.72*wet);
  if(impulse>g.peak)Object.assign(g,{peak:impulse,anchor,slip,wet});
 }
 return groups;
}

export function stepScrape(s,dt,time,rows=[],layout,weight){
 const field=s.offField,config=aircraftDefinition(s).scrapeHeat;
 if(!config||!field||dt<=0)return;
 const groups=contacts(rows,layout,config);
 if(!field.heat&&!Object.keys(groups).length)return;
 const heat=field.heat??={zones:{},events:[],peak:0};
 const {zones,events}=heat;
 heat.time=time;
 heat.wind={x:s.airData?.wind?.x??0,z:s.airData?.wind?.z??0};
 for(const [name,g] of Object.entries(groups))zones[name]??=region(g.anchor);
 // Freeze neighbours at the beginning of the substep. A flame cannot
 // propagate through two bays in one tick or depend on probe ordering.
 for(const [source,z] of Object.entries(zones)){
  if(!z.fire)continue;
  for(const name of adjacent[source]){
   if(zones[name])continue;
   const probes=aircraftDefinition(s).geometry.runwayContact.body;
   const anchor=probes.filter(p=>config.zones[name].includes(p.id))
    .sort((a,b)=>Math.abs(a.z-z.anchor.z)-Math.abs(b.z-z.anchor.z))[0];
   zones[name]=region(anchor);
  }
 }
 const flux={};
 for(const name of Object.keys(zones))flux[name]=adjacent[name].reduce((sum,k)=>sum+(zones[k]?.fire||0),0);
 let total=0;
 for(const [name,z] of Object.entries(zones)){
  const g=groups[name];
  z.temperature*=Math.exp(-config.cooling*(1+(z.wet||0))*dt);
  z.slip=z.load=0;
  if(g){
   // Solver impulses already partition support between probes. Cap
   // transient impact load separately from the normal damage channel.
   z.load=Math.min(1,g.impulse/(weight*dt));
   z.slip=g.slip>.5?g.slip:0;
   z.contact=g.anchor;
   z.wet=g.wet;
   if(!z.ignited)z.anchor=g.anchor;
   z.impact=Math.max(z.impact,g.impact);
   const rise=g.work*Math.min(1,weight*dt/g.impulse)/1e6/config.capacityMJ;
   z.temperature+=rise;
   z.wear+=rise*.32;
   z.leak=unit((z.impact+z.wear-.36)*2.2);
  }
  z.exposure+=flux[name]*dt/config.spreadSeconds;
  if(!z.ignited&&(z.exposure>=1||z.temperature>=config.ignition&&z.leak>0)){
   z.ignited=time;
   z.fire=.22;
   events.push({type:z.exposure>=1?'spread':'ignition',name,time});
  }
  if(z.fire){
   z.fire=unit(z.fire+dt*(.35*z.leak-.105+.18*flux[name]));
   if(!z.fire)events.push({type:'extinguished',time,name});
  }
  total+=z.fire;
 }
 heat.peak=Math.max(heat.peak,total);
 if(!heat.unsafe&&total>=1.55){
  heat.unsafe=true;
  events.push({type:'uncontrolled',time});
 }
}

export function firePenalty(field){
 const heat=field?.heat;
 return heat?.peak?Math.round(42+12*heat.peak):0;
}
