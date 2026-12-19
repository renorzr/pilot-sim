// Keep synchronous model builders and terrain dependencies out of the registry.
export {buildShanghaiScenery as shanghai} from './shanghai-scene.js';
export {buildShuangliuScenery as shuangliu} from './shuangliu-scene.js';
export {buildKansaiScenery as kansai} from './kansai-scene.js';
export {buildJfkScenery as jfk} from './jfk-scene.js';
export {buildLaxScenery as lax} from './lax-scene.js';
export {buildXiaoshanScenery as xiaoshan} from './xiaoshan-scene.js';
export {buildChangiScenery as changi} from './changi-scene.js';
export {buildDaxingScenery as daxing} from './daxing-scene.js';
export const structures=({features})=>({excludeFeatureIds:features.filter(f=>f.tags.building||['terminal','concourse','hangar'].includes(f.tags.aeroway)).map(f=>f.id)});
