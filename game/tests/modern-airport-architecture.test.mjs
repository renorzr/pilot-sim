import {gzipSync} from 'node:zlib';
import * as THREE from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const root=new URL('../../',import.meta.url);
const source=path=>readFile(new URL(path,root),'utf8');
const forbidden=/hongkong-(?:2010|modern-v|ground|layouts|city-world|bridge-revisions|neighborhoods)|recorded-airports\.(?:js|json)|stage-recorded-airports|archived-layouts|base-2010|modern-v\d+\.patch|recording\.json/;
const shared=[
 'airports/registry','airports/real-airport-world','airports/scenery-config','airports/mapped-city-world',
 'airports/airport-models','airports/city-mesh-layers','airports/airport-apron','airports/airport-architecture',
 'airports/city-structures','airports/city-viaducts','airports/city-region','airports/city-blocks','airports/city-near',
 'airports/city-cached-assets','airports/city-persistent-cache','airports/city-terrain-mesh','airports/arrival-apron',
 'terrain/heightfield','terrain/near-terrain','terrain/region-terrain','terrain/region-world','terrain/city-obstacles','missions/ground','missions/parking','missions/taxi-in','missions/aircraft-ground',
 'missions/departure-procedures','missions/aircraft-selection','missions/arrival-state','replay/replay-scenery','flight','comms/radio','comms/phrases','comms/runway-radio','i18n/index','sim/recorded-frame','views/destination-preparation'
];
test('shared build, flight and scene modules do not dispatch on a city or layout revision',async()=>{
 for(const file of [...shared.map(f=>'game/src/'+f+'.js'),'ops/build-runway-ground.mjs','ops/compile-airport.mjs','ops/compile-runway-radio.mjs','ops/build-arrival-taxi.mjs','ops/lib/runway-ground.mjs','ops/lib/arrival-clearance.mjs']){
  const code=await source(file);
  assert(!forbidden.test(code),file);
  for(const line of code.split('\n')){
   if(/^import .+\.json'/.test(line))continue;
   assert(!/(?:===?|!==?|case |startsWith\(|includes\(|endsWith\(|match\()\s*['"`/][^'"`/]*(?:hongkong|vhhh|\bhkg\b)|['"`][^'"`]*(?:hongkong|vhhh|\bhkg\b)[^'"`]*['"`]\s*[!=]==?|vhhh\/|(?:modern|2010)-v\d|prepareHongkong|sceneryFamily|HONGKONG\b.*\?/i.test(line),file+' '+line.slice(0,90));
  }
 }
});

test('ordinary cold graph and compiler need no prior layout or recording payload',async()=>{
 const guard=registerHooks({load(url,ctx,next){
  if(forbidden.test(url))throw Error('Unexpected recording dependency '+url);
  return next(url,ctx);
 }});
 try{
  const {HONGKONG:base}=await import('../src/airports/registry.js');
  const {createFlight}=await import('../src/flight.js');
  const {loadMappedCity}=await import('../src/airports/mapped-city-world.js');
  await import('../src/airports/city-mesh-layers.js');
  // Deny all other inputs, even if a compiler changes to read them via fs.
  const dir='ops/assets/airports/hkg',surface=JSON.parse(await source(dir+'/surface.json'));
  const inputs=['ops/compile-airport.mjs',dir,'ops/assets/hongkong/region',
   ...[surface.terrain,...surface.resources].map(r=>'ops/assets/hongkong/resources/'+r.file),
   'public/assets/cities/hongkong/modern-v4','public/assets/cities/hongkong/region','game/src/airports/data/hongkong.json'];
  const {stdout}=await promisify(execFile)(process.execPath,[
   '--permission',...inputs.map(path=>'--allow-fs-read='+path),inputs[0],'hkg','--check'
  ],{cwd:root});
  assert(stdout.includes(base.data.semanticHash));
  assert.equal(await base.scenery.cityLoader(),loadMappedCity);
  assert.equal(base.scenery.citySource.prepare,undefined);
  assert.equal(base.data.baseHash,undefined);
  assert.equal(base.data.patchHash,undefined);
  assert.equal(createFlight(null,{levelId:'hongkong-takeoff'}).ground.stand,'N24');
 }finally{guard.deregister();}
});

test('synthetic airport uses surveyed terrain frame, gate, generic tower and climb vectors',async()=>{
 const {surveyedAirport,registerRecordedAirport}=await import('../src/airports/registry.js');
 const {cityStructures}=await import('../src/airports/city-structures.js');
 const {cityRay}=await import('../src/terrain/city-obstacles.js');
 const {initialDeparture}=await import('../src/missions/departure-procedures.js');
 const {standSeed}=await import('../../ops/lib/runway-ground.mjs');
 const data={airportId:'sample',layoutId:'sample/survey',manifestHash:'unit',semanticHash:'geometry',defaultRunwayId:'09',defaultStand:'A1',
  airport:{ident:'TEST',latitude:1,longitude:2,elevationM:0},structures:{},
  runways:[{widthM:55,ends:[{id:'09',longitude:2,latitude:1},{id:'27',longitude:2.03,latitude:1}]}],
  osm:{features:[
   {id:'tower',tags:{building:'yes',height:'50'},architecture:{generator:'tower-v2',profile:'tiered-tower'},geometry:[[2,1.002],[2.0002,1.002],[2.0002,1.0022],[2,1.0022],[2,1.002]]},
   {id:'a',tags:{aeroway:'parking_position',ref:'A1'},geometry:[[2.01,1.002],[2.01,1.001]],maxSpanM:36}
  ]}};
 // A small indexed heightfield and an independent resource manifest.
 const mesh=new ArrayBuffer(60),words=new Uint32Array(mesh);
 words.set([0x32544b48,3,3]);
 new Float32Array(mesh,12,9).set([0,0,0,1,0,0,0,0,1]);
 words.set([0,2,1],12);
 const blobs={surface:gzipSync(new Uint8Array(mesh)),map:Buffer.from('image fixture')};
 const pin=(path,info)=>({...info,path,bytes:blobs[path].length,sha256:createHash('sha256').update(blobs[path]).digest('hex')});
 const manifest={layoutId:data.layoutId,revision:1,semanticHash:data.semanticHash,files:[
  pin('surface',{kind:'terrain',airportId:data.airportId,semanticHash:data.semanticHash,decodedBytes:60,vertices:3,indices:3}),
  pin('map',{kind:'imagery',width:1,height:1,bounds:[0,0,4,2]})
 ]};
 data.manifestHash=createHash('sha256').update(JSON.stringify(manifest)+'\n').digest('hex');
 data.manifestPath='manifest';data.revision=1;
 blobs.manifest=JSON.stringify({...manifest,tiles:[],sha256:data.manifestHash});
 const airport=surveyedAirport(data,{columns:2,rows:2,bounds:[0,0,2,4],heights:[0,0,0,0]},{vectorClearanceMSL:4200});
 registerRecordedAirport(airport);
 const tower=cityStructures(airport)[0],p={x:tower.cx,z:tower.cz};
 assert(tower.parts.length>=3&&cityRay({...p,y:90},{...p,y:0},airport));
 assert.equal(standSeed(airport).stand.ref,'A1');
 assert.equal(initialDeparture(airport,180).clearanceMSL,4200);
 const saved=globalThis.fetch,bitmap=globalThis.createImageBitmap;
 const terrain=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshStandardMaterial());
 const original=terrain.geometry,scene=new THREE.Scene();
 globalThis.fetch=async path=>new Response(blobs[path.slice(1)]);
 globalThis.createImageBitmap=async()=>({close(){}});
 let city;
 try{
  const load=await airport.scenery.cityLoader();
  city=await load({scene,terrain,airport,camera:new THREE.PerspectiveCamera()});
  city.activate();
  assert.equal(city.stats().layoutId,data.layoutId);
  assert.equal(terrain.geometry.attributes.position.count,3);
  assert(city.stats().active&&city.stats().builtTiles>0);
 }finally{
  city?.dispose();globalThis.fetch=saved;globalThis.createImageBitmap=bitmap;
  original.dispose();terrain.material.dispose();
 }
 assert(terrain.geometry===original&&!scene.children.length);
});

test('every surveyed stand clears its bridge and has verified directional connections',async()=>{
 const {HONGKONG:base,airportOf,airportRunwayId,runwayOptions,runwayOf}=await import('../src/airports/registry.js');
 const {sweptCityContact}=await import('../src/terrain/city-obstacles.js');
 const {airportSupportsAircraft}=await import('../src/missions/aircraft-selection.js');
 const {aircraftDeparture}=await import('../src/missions/aircraft-ground.js');
 const {standSeed,buildRunwayGround}=await import('../../ops/lib/runway-ground.mjs');
 const {parkingRoutes,parkingOptions}=await import('../src/missions/parking.js');
 const saved=globalThis.fetch;
 globalThis.fetch=async path=>new Response(await readFile(new URL('public'+path,root)));
 try{
 const stands=base.data.osm.features.filter(f=>f.tags.aeroway==='parking_position');
 assert(stands.length>1);
 for(const f of stands){
  const ref=f.tags.ref,seed=standSeed(base,ref);
  assert(f.osmId&&f.sourceId);
  for(const model of ['a319','a320','a330-342','a380']){
   const allowed=airportSupportsAircraft(base.id,model,ref);
   assert.equal(allowed,model!=='a380'&&(ref==='N24'||model!=='a330-342'),ref+'/'+model);
   if(!allowed)continue;
   const s={aircraft:{model},airportId:base.id,pitch:0,roll:0};
   const {stand}=aircraftDeparture({...seed,airportId:base.id,hold:seed.stand,taxiPoints:[seed.stand],entryPoints:[seed.stand]},s);
   const pose={...s,...stand,y:runwayOf(s).ground};
   assert(!sweptCityContact(pose,{...pose,x:seed.handoff.x,z:seed.handoff.z}),ref+'/'+model);
  }
  for(const {id} of runwayOptions(base)){
   const a=airportOf(airportRunwayId(base,id));
   const {departure,arrival}=buildRunwayGround(a,base,seed,base.groundOptions);
   const inbound=!(ref==='N34'&&['07L','25R'].includes(id));
   assert(departure,ref+'/'+id);
   assert.equal(!!arrival?.exits.length,inbound,ref+'/'+id);
   assert.equal(parkingOptions(a,'a320',{arrival:true}).some(s=>s.ref===ref),inbound);
   const planned=await parkingRoutes(a,'a320',ref,{arrival:inbound});
   assert.equal(planned.departure.stand.ref,ref);
   if(!inbound)continue;
   assert.equal(planned.arrival.exits.length,arrival.exits.length);
   assert.equal(departure.stand.ref,ref);
   assert.equal(arrival.stand.ref,ref);
   for(const e of arrival.exits){
    const p=e.points.at(-1),q=e.points.at(-2);
    assert(Math.hypot(p.x-arrival.stand.x,p.z-arrival.stand.z)<.01);
    assert(Math.cos(Math.atan2(p.x-q.x,q.z-p.z)-arrival.stand.yaw)>.99);
   }
  }
 }
 }finally{globalThis.fetch=saved;}
});

test('bilingual runway messages resolve the queued recording, caption and prefetch for every end',async()=>{
 const {HONGKONG,runwayOptions}=await import('../src/airports/registry.js');
 const {createFlight}=await import('../src/flight.js');
 const {queueRadio,clipUrl}=await import('../src/comms/radio.js');
 const {scripts}=await import('../src/comms/runway-radio.js');
 const {radioLineText}=await import('../src/i18n/index.js');
 const {radioPhrasePlan,radioPhrasePrefetch}=await import('../src/comms/phrases.js');
 for(const {id} of runwayOptions(HONGKONG))for(const language of ['zh','en']){
  const s=createFlight(null,{levelId:'hongkong-takeoff',runwayId:id});
  s.radio.language=language;
  const warm=new Set(radioPhrasePrefetch(s).map(p=>p.key));
  for(const event of Object.keys(scripts[id].zh))assert(queueRadio(s,event),id+'/'+event);
  for(const line of s.radio.pending){
   const plan=radioPhrasePlan(line.clip,language,line.speakerVoice);
   assert(plan&&warm.has(plan.key),line.clip);
   if(line.event!=='preparation'){
    assert.equal(plan.runwayId,id);
    assert.equal(radioLineText(line,language),scripts[id][language][line.event][Number(line.clip.split('-').at(-1))][1]);
   }
   assert(clipUrl(line.clip,language,line.speakerVoice).includes(plan.source.file));
   const bytes=await readFile(new URL('public/'+plan.source.file,root));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),plan.source.sha256);
  }
 }
});

test('cold modern → event → old recordings → warm modern resolves frames before playback',async()=>{
 const {prepareRecordedAirport,prepareRecording}=await import('../src/replay/recorded-airports.js');
 const {airportOf,seaAt}=await import('../src/airports/registry.js');
 const {createFlight}=await import('../src/flight.js');
 const {FlightRecording}=await import('../src/replay/flight-recording.js');
 const {layoutIdentity}=await import('../src/airports/layout-identity.js');
 const {mappedCacheNamespaces}=await import('../src/airports/city-persistent-cache.js');
 const modern=airportOf('hongkong@07L'),seen=[],keys=new Set();
 const read=path=>{seen.push(path);return readFile(new URL('public/'+path,root));};
 assert.equal(prepareRecordedAirport(modern.id,read),null);
 await prepareRecordedAirport('hongkong-2010-v1',read);
 const event=createFlight(null,{levelId:'history-cx780'});
 assert.equal(event.runwayId,'07L');
 assert.equal(airportOf(event).runway.physicalId,'vhhh/old-north');
 assert.equal(seen.length,1);
 for(const era of ['modern-v1','modern-v2','modern-v3','2010-v1','2010-v2','modern-v4']){
  const modernEra=era.startsWith('modern');
  const data=JSON.parse(await source('public/assets/cities/hongkong/'+era+'/manifest.json'));
  const airportId=modernEra?'hongkong@07L':'hongkong-2010-v1';
  const state=createFlight(null,{levelId:modernEra?'hongkong-landing':'history-cx780',runwayId:'07L'});
  const airportLayout={layoutId:data.layoutId,revision:data.revision,manifestHash:data.sha256,semanticHash:data.semanticHash,runwayFrame:airportId};
  const recording=new FlightRecording();
  recording.observe({...state,airportId,airportLayout});
  await prepareRecording(recording,read);
  const frame=recording.sample(0,state.time),a=airportOf(frame);
  assert.equal(a.runway.id,'07L');
  assert.equal(layoutIdentity(a).manifestHash,data.sha256);
  const pt=a.project(113.897,22.327);
  assert.equal(seaAt(a,pt.x,pt.z),!modernEra);
  keys.add(mappedCacheNamespaces(a,data,a.scenery.citySource.id).namespaces.models);
 }
 assert.equal(keys.size,6);
 assert.equal(new Set(seen).size,5);
 assert.equal(seen.length,5);
 assert(airportOf(modern.id)===modern);
});

import {parse} from '@babel/parser';

// Propagate literal aliases (including arrays and folded concatenation).
// The other operand can be any expression, e.g. a split frame ID or a
// destructured/renamed property. Declarations in the registry are data.
function identityBranches(code,ids){
 const nodes=[],bindings=new Map();
 function visit(node){
  if(!node?.type)return;
  nodes.push(node);
  if(node.type==='VariableDeclarator'&&node.id.type==='Identifier')bindings.set(node.id.name,node.init);
  if(node.type==='ImportSpecifier'&&ids.has(node.imported.name.toLowerCase()))
   bindings.set(node.local.name,{type:'StringLiteral',value:node.imported.name});
  for(const child of Object.values(node))if(Array.isArray(child))child.forEach(visit);else if(child?.type)visit(child);
 }
 visit(parse(code,{sourceType:'module'}));
 function literal(n,depth=0){
  if(!n||depth>8)return;
  const next=x=>literal(x,depth+1);
  if(n.type==='StringLiteral')return n.value;
  if(n.type==='Identifier'){
   if(n.name===n.name.toUpperCase()&&ids.has(n.name.toLowerCase()))return n.name;
   return next(bindings.get(n.name));
  }
  if(n.type==='MemberExpression'&&n.property.name==='id')return next(n.object);
  if(n.type==='NewExpression'&&n.callee.name==='Set')return next(n.arguments[0]);
  if(n.type==='CallExpression'&&['airportOf','airportBaseId','airportRunwayId'].includes(n.callee.name))return next(n.arguments[0]);
  if(n.type==='BinaryExpression'&&n.operator==='+'){
   const a=next(n.left),b=next(n.right);
   if(a!=null&&b!=null)return a+b;
  }
  if(n.type==='ArrayExpression')return n.elements.map(next);
  if(n.type==='RegExpLiteral')return n.pattern.replace(/\{\d+(,\d*)?\}/g,'');
  if(n.type==='TemplateLiteral')return n.quasis.map(q=>q.value.raw).join('@');
 }
 function identity(value){
  if(Array.isArray(value))return value.some(identity);
  return typeof value==='string'&&(/(?:modern|2010)-v\d/i.test(value)||
   value.toLowerCase().split(/[^a-z0-9-]+/).some(k=>ids.has(k)||/^(?:0?[1-9]|[12]\d|3[0-6])[lrc]?$/.test(k)));
 }
 const hits=[];
 for(const n of nodes){
  let args=[];
  if(n.type==='BinaryExpression'&&['==','===','!=','!==','in'].includes(n.operator))args=[n.left,n.right];
  if(n.type==='SwitchCase')args=[n.test];
  if(n.type==='CallExpression'&&['startsWith','endsWith','includes','has','match','test','indexOf'].includes(n.callee.property?.name))
   args=[n.callee.object,...n.arguments];
  const fixedRevision=args.some(a=>a?.type==='NumericLiteral')&&args.some(a=>/revision$/i.test(a?.name??a?.property?.name));
  if(fixedRevision||args.some(a=>identity(literal(a))))hits.push(n.loc.start.line);
 }
 return hits;
}
test('common runtime and compilers reject airport, region, layout and runway dispatch through aliases',async()=>{
 const {AIRPORTS}=await import('../src/airports/registry.js');
 const ids=new Set(AIRPORTS.flatMap(a=>[a.id,a.region?.id,a.iata,a.ident,a.cityId]).filter(Boolean).map(x=>x.toLowerCase()));
 for(const example of [
  "const key='la'+'x'; if(frame.split('@')[0]===key) act()",
  "const bases=new Set(['jfk']); if(bases.has(id)) act()",
  "if(airportBaseId(a)===airportOf('lax').id) act()",
  "if(scene.revision===4) act()",
  "const ends=['16L']; const {id:end}=runway; ends.includes(end)",
  "switch(v){case 'modern-v4':break}", "if(/^jfk@/.test(a)) act()",
  "const {region:r}=a; if('new-york'===r.id) act()",
  "import {LAX as field} from './registry.js'; if(field===a) act()"
 ])assert(identityBranches(example,ids).length,example);
 const modules=[...shared,'airports/woodland-data','airports/ground-profiles','airports/obstacle-providers',
  'airports/regional-traffic-data','airports/city-layout','regions/scenery-source','regions/new-york-bridge','regions/water-world','views/enroute-ground','missions/catalog','airports/procedures',
  'airports/kansai-approach-lights','airports/shanghai-buildings','terrain/mountain-surface','terrain/mountain-material',
  'terrain/mountain-height-texture','terrain/runway-surface','terrain/awareness','missions/arrival','missions/airline-navigation','world'];
 for(const path of [...modules.map(m=>'game/src/'+m+'.js'),...['build-runway-ground','build-arrival-taxi','compile-runway-radio','compile-airport','lib/runway-ground','lib/arrival-clearance'].map(m=>'ops/'+m+'.mjs')]){
  const hits=identityBranches(await source(path),ids);
  assert.equal(hits.length,0,path+' lines '+hits.join(','));
 }
});

test('a new source can opt into sea clipping, an approach pier, taxi offsets and a sector without a city branch',async()=>{
 const {airportOf,airportRunwayId,registerRecordedAirport,surveyedAirport}=await import('../src/airports/registry.js');
 const {surfaceHeight}=await import('../src/terrain/heightfield.js');
 const {approachFacilities}=await import('../src/airports/obstacle-providers.js');
 const {clearancePath}=await import('../src/missions/aircraft-ground.js');
 const {initialDeparture}=await import('../src/missions/departure-procedures.js');
 const base=surveyedAirport({
  airportId:'isle',layoutId:'sample/isle',defaultRunwayId:'09',airport:{latitude:0,longitude:0,elevationM:10},
  runways:[{widthM:45,ends:[{id:'09',longitude:0,latitude:0},{id:'27',longitude:.03,latitude:0}]}],
  osm:{features:[{tags:{water:'sea'},geometry:[[-.01,-.01],[-.001,-.01],[-.001,.01],[-.01,.01],[-.01,-.01]]}]}
 },{columns:2,rows:2,bounds:[-1,-1,1,1],heights:[10,10,10,10]},{
  groundProfile:{corridors:[{name:'A',minSpanM:70,x:[0,20],z:[0,10,20,30],offsetX:2}]},
  departures:{'27':[{before:90,id:'EAST',legs:[]},{id:'OTHER',legs:[]}]},
 });
 base.scenery.approachFacility='pier';
 registerRecordedAirport(base);
 const opposite=airportOf(airportRunwayId(base,'27'));
 for(const a of [base,opposite]){
  const p=a.project(-.0011,0);
  assert.equal(surfaceHeight(p.x,p.z,a),-10);
 }
 assert(approachFacilities[base.scenery.approachFacility].layout(base).pier);
 assert.equal(initialDeparture(opposite,89).id,'EAST');
 assert.equal(initialDeparture(opposite,90).id,'OTHER');
 const path=[{x:10,z:15}];
 assert.equal(clearancePath(path,base.id,'a380')[0].x,12);
 assert.equal(clearancePath(path,base.id,'a320')[0].x,10);
});
