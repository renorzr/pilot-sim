import release from './asset-packs.js';
const defaultBase=import.meta.env?.BASE_URL||'/';
const assetOrigin=import.meta.env?.VITE_ASSET_ORIGIN??(import.meta.env?.PROD?release.origin:'');
// Explicit base keeps Node fixtures and embedding adapters deterministic.
export function resolveAssetUrl(path,base,origin,packs=release.packs){
 if(/^(?:https?:|data:|blob:)/.test(path))return path;
 const clean=path.replace(/^\/+/, '');
 const pack=origin&&packs.find(p=>clean.startsWith(p.prefix));
 if(pack)return origin.replace(/\/+$/,'')+'/'+pack.path+clean.slice(pack.prefix.length);
 return(base.endsWith('/')?base:base+'/')+clean;
}
// Application links/small media retain Pages prefixes. Only pinned data packs
// use OSS; VITE_ASSET_ORIGIN="" produces an explicitly local/offline build.
export function siteUrl(path,base){
 return resolveAssetUrl(path,base??defaultBase,base===undefined?assetOrigin:'');
}
