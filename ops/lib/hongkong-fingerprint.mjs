import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';

export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

// Use source bytes, not Git HEAD or Vite chunk names. Compiled layouts also
// carry the manifest digests checked by the runtime resource loader.
export function sceneFingerprint(root){
 const files=['game/src/replay/recorded-airports.js','game/src/replay/recorded-airports.json',
  'game/hongkong-review.html','game/src/terrain/data/regions-v1.json','game/src/terrain/data/global-v1.json','game/src/terrain/data/cover-v1.json','game/package-lock.json',
  ...['urls','missions/ground','missions/taxi-in','regions/scenery-frame','regions/water-world',
   'views/earth-render-frame','terrain/surface-triangles','terrain/heightfield','terrain/global-terrain','terrain/near-terrain','terrain/region-terrain','terrain/region-world','terrain/surface-color','terrain/mountain-surface','terrain/mountain-material',
   'regions/scenery-source','airports/scenery-config','airports/mapped-city-world',
   'airports/dense-city-render','airports/city-cell-stream','airports/city-light-profile','airports/city-night-lighting','airports/city-district-lights',
   'airports/registry','airports/real-airport-world','airports/convex-obstacle',
   'airports/city-cached-assets','airports/city-persistent-cache','airports/water-surfaces',
   'airports/polygon-mask'].map(name=>'game/src/'+name+'.js')];
 for(const [dir,pattern] of [
  ['game/src/airports',/^(hongkong-|ground-|runway-|airport-|city-).*\.js$/],
  ['game/src/airports/data',/^(?:hongkong.*|runway-ground)\.json$/],
  ['ops/assets/hongkong/archive',/\.json$/],
  ['ops/assets/hongkong/resources',/\.(json|webp|gz)$/]
 ])for(const name of readdirSync(join(root,dir)))if(pattern.test(name))files.push(dir+'/'+name);
 return sha256(JSON.stringify([...new Set(files)].sort().map(file=>[file,sha256(readFileSync(join(root,file)))])));
}
