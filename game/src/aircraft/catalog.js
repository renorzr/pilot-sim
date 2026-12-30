import b744Paint from './b747-400-livery-manifest.json' with {type:'json'};
import a321Paint from './a321-211-livery-manifest.json' with {type:'json'};
import classic from './737-300-livery-manifest.json' with {type:'json'};
import a330342Paint from './a330-342-livery-manifest.json' with {type:'json'};
import a330Paint from './a330-203-livery-manifest.json' with {type:'json'};
import a319Paint from './a319-livery-manifest.json' with {type:'json'};
import manifest from './livery-manifest.json' with {type:'json'};
import a380Paint from './a380-livery-manifest.json' with {type:'json'};
import {siteUrl} from '../urls.js';
import {aircraftDefinition,DEFAULT_DEFINITION} from './registry.js';
// Register each UV contract's independent paint catalog here. Geometry and
// physics definitions never assume another model uses the A320 atlas.
const paintCatalogs=Object.freeze({[b744Paint.uvLayout]:b744Paint,[a321Paint.uvLayout]:a321Paint,[classic.uvLayout]:classic,[a330342Paint.uvLayout]:a330342Paint,[a330Paint.uvLayout]:a330Paint,[manifest.uvLayout]:manifest,[a380Paint.uvLayout]:a380Paint,[a319Paint.uvLayout]:a319Paint});
const paintVersion=(layout,name,version)=>{const entry=paintCatalogs[layout]?.liveries[name];return entry?.versions?.[version]??(entry?.revision===version?entry:undefined);};

// Immutable resource identities are recorded with each flight segment. A new
// unwrap requires a new model/layout version, never repacking an existing atlas.
export const DEFAULT_AIRCRAFT=DEFAULT_DEFINITION.defaultAppearance;
export function resolveAircraft(spec=DEFAULT_AIRCRAFT){
 const definition=aircraftDefinition(spec),value={...definition.defaultAppearance,...spec},asset=definition.visual.assetVersions[String(value.assetVersion)];
 // An explicit paint ID without a recorded revision uses its own current
 // revision, which may differ from the model's default (e.g. N106US).
 // The 737 moved its windows from the atlas into the mesh without
 // changing UVs. A pinned model needs its matching generation of paint.
 if(asset?.liveryVersion!==undefined){
  if(spec.liveryVersion!==undefined&&spec.liveryVersion!==asset.liveryVersion)throw new Error('Incompatible aircraft model and livery versions');
  value.liveryVersion=asset.liveryVersion;
 }else if(spec.livery&&spec.liveryVersion===undefined)value.liveryVersion=paintCatalogs[value.uvLayout]?.liveries[spec.livery]?.revision;
 if(!asset||value.uvLayout!==asset.uvLayout||!paintVersion(value.uvLayout,value.livery,value.liveryVersion)||!definition.visual.variants[value.variant])throw new Error('Unsupported aircraft appearance: '+JSON.stringify(value));
 return value;
}
export const aircraftIdentity=spec=>{const a=resolveAircraft(spec);return[a.model,a.definitionVersion,a.assetVersion,a.variant,a.livery,a.liveryVersion,a.uvLayout].join(':');};
export function aircraftResources(spec,size=2048){
 const appearance=resolveAircraft(spec),paint=paintVersion(appearance.uvLayout,appearance.livery,appearance.liveryVersion).textures[String(size)];
 if(!paint)throw new Error('Unsupported aircraft texture size: '+size);
 const asset=aircraftDefinition(appearance).visual.assetVersions[String(appearance.assetVersion)];
 return{appearance,asset,model:siteUrl(asset.path),paint:{...paint,url:siteUrl(paint.path)+'?v='+paint.sha256.slice(0,16)},transcoder:siteUrl('assets/aircraft/basis/three-0.187.0/')};
}
export function aircraftTextureSize(renderer,{width=globalThis.innerWidth||0,height=globalThis.innerHeight||0,pixelRatio=globalThis.devicePixelRatio||1}={}){
 // Mobile/ordinary landscape views stay at 2K. High resolution desktop views
 // use 4K only when the renderer can accommodate it; never load both atlases.
 return renderer?.capabilities.maxTextureSize>=4096&&Math.min(width,height)>=900&&Math.max(width,height)*Math.min(pixelRatio,1.75)>=2500?4096:2048;
}

// Only compatible paints are offered by menus. Strict replay resolution above
// still rejects unknown/retired identities rather than substituting a paint.
export function aircraftLiveries(source){
 const d=aircraftDefinition(source),layout=d.defaultAppearance.uvLayout;
 const pinned=d.visual.assetVersions[d.defaultAppearance.assetVersion].liveryVersion;
 return Object.entries(paintCatalogs[layout].liveries)
  .filter(([id])=>pinned===undefined||paintVersion(layout,id,pinned))
  .map(([id,l])=>({id,name:l.name??({'yunji':'云际','yunji-a319':'云际','yunji-a380':'云际','us-airways-n106us-2009':'US Airways N106US · 2009','qantas-vh-oqa-2010':'Qantas VH-OQA · 2010','sichuan-b6419-2018':'Sichuan B-6419 · 2018','air-france-fgzcp-2009':'Air France F-GZCP · 2009'}[id]??id),version:pinned??l.revision??Math.max(...Object.keys(l.versions).map(Number))}));
}
