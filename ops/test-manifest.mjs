import {standDirectory,layoutDirectories} from './lib/hongkong-outputs.mjs';
import {mapSources} from '../game/scripts/map-sources.mjs';
// The single inventory used by local entry points, selectors and release CI.
// Bounded checks reject inventory drift before execution. Full checks also
// refuse to pass until the inventory is reconciled.
export const flightChecks = [
  "ops/check-hongkong-data.mjs",
  "ops/check-aircraft-liveries.mjs",
  "ops/audit-runway-geometry.mjs",
  "ops/check-pilot-voices.mjs",
  "ops/check-radio-phrases.mjs",
  "ops/check-runway-radio.mjs",
  "ops/check-us1549.mjs",
  "ops/check-qf32.mjs",
  "ops/check-af447-assets.mjs",
  "ops/check-sichuan.mjs",
  "ops/check-sichuan-scenery.mjs",
  "ops/check-us1549-water.mjs",
  "ops/check-nyc-region.mjs",
  "ops/check-lga-data.mjs",
  "ops/check-rescue-audio.mjs",
  "ops/check-history-opening.mjs",
  "ops/check-failure-audio.mjs"
];
export const buildChecks = [
  "ops/check-xiaoshan-city-data.mjs",
  "ops/check-changi-city-data.mjs",
  "ops/check-jfk-city-data.mjs",
  "ops/check-kansai-city-data.mjs",
  "ops/check-daxing-city-data.mjs",
  "ops/check-shuangliu-city-data.mjs",
  "ops/check-woodlands.mjs",
  "ops/check-road-traffic.mjs",
  "ops/check-regional-traffic.mjs"
];
export const generators = [
  "ops/compile-hongkong-layouts.mjs",
  "ops/build-hongkong-ground.mjs",
  "ops/build-nyc-region-metadata.mjs",
  "ops/build-cockpit-fcu-frame.mjs",
  "ops/build-lax-city-layout.mjs",
  "ops/build-shot-anchors.mjs",
  "game/scripts/prepare-map-sources.mjs"
];
export const testFiles = [
  {"file":"game/tests/touch-stick.test.mjs","domain":"flight"},
  {"file":"game/tests/ci605-story.test.mjs","domain":"history"},
  {"file":"game/tests/kai-tak-approach.test.mjs","domain":"history"},
  {"file":"game/tests/kai-tak-layout.test.mjs","domain":"history"},
  {"file":"game/tests/boarding-announcement.test.mjs","domain":"presentation"},
  {"file":"game/tests/tower-lighting.test.mjs","domain":"scenery"},
  {"file":"game/tests/taxi-surface-geometry.test.mjs","domain":"scenery"},
  {"file":"game/tests/hongkong-scenery.test.mjs","domain":"scenery"},
  {"file":"game/tests/region-terrain.test.mjs","domain":"scenery"},
  {"file":"game/tests/modern-airport-architecture.test.mjs","domain":"scenery"},
  {"file":"game/tests/earth-render-frame.test.mjs","domain":"scenery"},
  {"file":"game/tests/global-terrain.test.mjs","domain":"scenery"},
  {"file":"game/tests/hongkong-layouts.test.mjs","domain":"scenery"},
  {"file":"game/tests/hongkong-flight.test.mjs","domain":"flight"},
  {"file":"game/tests/a330-cockpit-geometry.test.mjs","domain":"aircraft"},
  {"file":"game/tests/cx780.test.mjs","domain":"flight"},
  {"file":"game/tests/a321-211.test.mjs","domain":"aircraft"},
  {"file":"game/tests/a330-342.test.mjs","domain":"aircraft"},
  {"file":"game/tests/737-300-flight.test.mjs","domain":"flight"},
  {"file":"game/tests/airbus-fcu.test.mjs","domain":"flight"},
  {"file":"game/tests/a330-342-flight.test.mjs","domain":"flight"},
  {
    "file": "game/tests/flight.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/altitude.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/approach.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/physics.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/taca110.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/ground-scrape-heat.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/off-field-landing.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/runway-contact.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/logbook.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/levels.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/terrain.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/terrain-airport-prediction.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/comms.test.mjs",
    "domain": "comms"
  },
  {
    "file": "game/tests/flight-identity.test.mjs",
    "domain": "comms"
  },
  {
    "file": "game/tests/radio-phrases.test.mjs",
    "domain": "comms"
  },
  {
    "file": "game/tests/radio-manual-review.test.mjs",
    "domain": "comms"
  },
  {
    "file": "game/tests/multi-runway.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/runway-exit-signs.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/kansai-approach-lights.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/arrival-taxi.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/arrival-tow.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/arrival-motion.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/stall-recovery.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/touch-and-go.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/emergency-radio.test.mjs",
    "domain": "comms"
  },
  {
    "file": "game/tests/soundscape.test.mjs",
    "domain": "comms"
  },
  {
    "file": "game/tests/i18n.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/urls.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/airports.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/ground.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/pushback.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/airline-dispatch.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/airline-events.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/airline.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/departures.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/changi.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/map-projection.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/airline-planner.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/coastal-mask.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/environment-renderer.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/follow-me.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/ground-dispatch.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/airport-operations.test.mjs",
    "domain": "scenery"
  },
  {"file":"game/tests/ural178.test.mjs","domain":"history"},
  {"file":"game/tests/ural178-departure.test.mjs","domain":"history"},
  {
    "file": "game/tests/ural178-scenery.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/world-airports.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/nyc-region.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/new-york-bridge.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/lga.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/lga-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/views.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/airport-presentation.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/aircraft-visual.test.mjs",
    "domain": "aircraft"
  },
  {
    "file": "game/tests/aircraft-livery.test.mjs",
    "domain": "aircraft"
  },
  {
    "file": "game/tests/aircraft-foundation.test.mjs",
    "domain": "aircraft"
  },
  {
    "file": "game/tests/airline-aircraft.test.mjs",
    "domain": "aircraft"
  },
  {
    "file": "game/tests/shanghai.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/shanghai-height-data.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/shanghai-landmarks.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/pudong-ground.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/b747-400.test.mjs",
    "domain": "aircraft"
  },
  {
    "file": "game/tests/a380.test.mjs",
    "domain": "aircraft"
  },
  {
    "file": "game/tests/lax-hollywood-sign.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/lax-santa-monica-pier.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/lax-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/xiaoshan-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/changi-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/jfk-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/button-interactions.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/time-acceleration.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/offline.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/pwa.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/frame-loop.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/runway-taxi-markings.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/taxi-speed.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/navigation-turns.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/lateral-navigation.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/loading-progress.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/city-persistent-cache.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/city-rendering.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/journey.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/asset-store.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/kansai-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/route-protection.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/auto-cruise.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/continuous-flight.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/cruise-transition.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/destination-preparation.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/daxing-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/shuangliu.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/shuangliu-city.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/pilot-voices.test.mjs",
    "domain": "comms"
  },
  {
    "file": "game/tests/woodlands.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/road-traffic.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/airport-traffic.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/regional-traffic.test.mjs",
    "domain": "scenery"
  },
  {
    "file": "game/tests/diagnostics.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/replay.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/shot-director.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/setting-shots.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/replay-selection.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/qf32.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/sichuan.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/sichuan-survival.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/sichuan-difficulty.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/sichuan-scenery.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/sichuan-balance.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/sichuan-intro.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/us1549.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/us1549-experience.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/us1549-tuning.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/us1549-decisions.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/ditching-guide.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/failure-presentation.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/failure-audio.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/rescue-media.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/history-opening.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/configuration-alerts.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/alerts-replay.test.mjs",
    "domain": "presentation"
  },
  {
    "file": "game/tests/flight-envelope.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/water-wake.test.mjs",
    "domain": "flight"
  },
  {
    "file": "game/tests/af447.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/af447-recovery.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/af447-progress.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/af447-media.test.mjs",
    "domain": "history"
  },
  {
    "file": "game/tests/af447-v2.test.mjs",
    "domain": "history"
  }
];
export const quickFiles = ['game/tests/urls.test.mjs','game/tests/frame-loop.test.mjs','game/tests/time-acceleration.test.mjs','game/tests/asset-store.test.mjs','ops/tests/test-orchestration.test.mjs','game/tests/integrated-fixtures.test.mjs'];
export const domains = ['flight','comms','aircraft','scenery','history','presentation','tooling','hosting'];
export const toolingFiles=['ops/tests/asset-release.test.mjs','ops/tests/test-orchestration.test.mjs','ops/tests/qa-output-scope.test.mjs','ops/tests/qa-history-cleanup.test.mjs','ops/tests/publish-oss-site.test.mjs','game/tests/integrated-fixtures.test.mjs'];
export const siteFile='game/tests/sites-worker.test.mjs';
export const allSuiteFiles=[...new Set([...testFiles.map(t=>t.file),...toolingFiles,siteFile])];
export const sourceInputs=['game/src','game/tests','game/worker','game/.openai','game/vite.config.mjs','game/scripts','game/package.json','game/package-lock.json','ops','public/assets','.github','LICENSES','game/.env','game/.env.local','game/.env.production','game/.env.production.local'];
export const checkDomain=id=>/pilot|radio/.test(id)?'comms':/aircraft/.test(id)?'aircraft':/qf32|us1549|sichuan|af447|history|rescue|failure/.test(id)?'history':'scenery';
export function tasksFor({checkDomains,files=testFiles.map(t=>t.file),build=false,release=false,smoke=false,quick=false,base='/',pagesBase='/pilot-sim/'}={}){
 const tasks=[];
 const add=(id,kind,deps=[],extra={})=>tasks.push({id,kind,domain:kind==='tests'?'selected':kind==='sites'?'hosting':kind==='script'?checkDomain(id):'tooling',deps,inputs:sourceInputs,outputs:[],assertions:['docs/testing/coverage-map.json#'+id],...extra});
 add('assets','assets',[],{inputs:['ops/assets/store-lock.json','ops/asset-store.mjs','ops/lib/asset-validation-context.mjs','ops/lib/asset-cache.mjs','ops/lib/check-context.mjs','ops/lib/local-site.mjs']});
 const selectedGenerators=quick?[]:(build||release?generators:generators.slice(0,3));
 for(const script of selectedGenerators)add(script,'script',['assets',...(['ops/build-shot-anchors.mjs','game/scripts/prepare-map-sources.mjs'].includes(script)?['ops/build-lax-city-layout.mjs']:script==='ops/build-hongkong-ground.mjs'?['ops/compile-hongkong-layouts.mjs']:[])],{script,inputs:generatorInputs[script],outputs:generatorOutputs[script]});
 const generated=selectedGenerators;
 const checks=quick||smoke?[]:[...new Set([...flightChecks,...(build||release?buildChecks:[])])].filter(id=>!checkDomains||checkDomains.includes(checkDomain(id)));
 for(const script of checks)add(script,'script',['assets',...generated],{script,...(buildChecks.includes(script)?
  {dataInputs:['ops/assets/store-lock.json','public/assets/cities/hongkong','game/package.json','ops/lib/local-site.mjs']}: {})});
 const preflight=quick?[]:['assets',...generated,...checks];
 add('tests','tests',smoke?[]:preflight,{files});
 if(build||release){
  add('assets-final','verify',preflight);
  add('build-oss','build',['assets-final'],{base,output:release?'game/dist/oss':'game/dist',outputs:[release?'game/dist/oss':'game/dist']});
  add('sites-oss','sites',['build-oss'],{base,output:release?'game/dist/oss':'game/dist',files:[siteFile]});
 }
 if(release){
  if(!smoke){add('python','python');add('tooling','tests',[],{files:toolingFiles});}
  add('build-pages','build',['assets-final'],{base:pagesBase,output:'game/dist/pages',outputs:['game/dist/pages']});
  add('sites-pages','sites',['build-pages'],{base:pagesBase,output:'game/dist/pages',files:[siteFile]});
 }
 return tasks;
}
// Data read through fs (including computed URLs). Module imports are walked
// separately. The ground compiler owns the nested stands, the layout compiler
// owns the rest of the Hong Kong tree. Recorded editions are checked inputs.
export {standDirectory};
export const generatorInputs={
 'ops/compile-hongkong-layouts.mjs':['ops/assets/airports/hkg','ops/assets/hongkong','game/src/replay/recorded-airports.json',
  ...['ground','bridge-revisions','neighborhoods','region','2010-v1','2010-v2','modern-v1','modern-v2','modern-v3'].map(id=>'game/src/airports/data/hongkong-'+id+'.json')],
 'ops/build-hongkong-ground.mjs':['game/src/airports/data/hongkong.json'],
 'ops/build-nyc-region-metadata.mjs':['public/assets/cities/us1549/imagery-river-v1.json'],
 'ops/build-cockpit-fcu-frame.mjs':['public/assets/cockpit-frame.png','public/assets/cockpit-fcu-recess.png','ops/assets/cockpit-fcu-recess.json','ops/assets/737-classic-frame.svg','game/src/views/fcu-layout.json'],
 'ops/build-lax-city-layout.mjs':['game/src/airports/data/lax-city.json','public/assets/cities/lax/buildings-v2.json','public/assets/cities/lax/buildings-v2.bin.gz'],
 'ops/build-shot-anchors.mjs':['game/src/airports/data/lax-city-physics.json'],
 'game/scripts/prepare-map-sources.mjs':[...mapSources.values()].map(name=>'game/src/airports/data/'+name),
};
export const generatorOutputs={
 'ops/build-hongkong-ground.mjs':['game/src/airports/data/runway-ground.json',standDirectory],
 'ops/compile-hongkong-layouts.mjs':['game/src/airports/data/hongkong.json',...layoutDirectories],
 'ops/build-nyc-region-metadata.mjs':['public/assets/cities/new-york/imagery-v1.json'],
 'ops/build-cockpit-fcu-frame.mjs':['public/assets/cockpit-frame-fcu.svg','public/assets/737-classic-v1.svg'],
 'ops/build-lax-city-layout.mjs':['game/src/airports/data/lax-city-physics.json'],
 'ops/build-shot-anchors.mjs':['game/src/replay/landmark-anchors.json'],
 'game/scripts/prepare-map-sources.mjs':['public/assets/maps'],
};
