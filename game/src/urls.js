import release from './asset-packs.js';
const media=typeof __YUNJI_MEDIA__==='undefined'?{}:__YUNJI_MEDIA__;
const defaultBase=import.meta.env?.BASE_URL||'/';
const assetOrigin=import.meta.env?.VITE_ASSET_ORIGIN??(import.meta.env?.PROD?release.origin:'');
// Explicit base keeps Node fixtures and embedding adapters deterministic.
export function resolveAssetUrl(path,base,origin,packs=release.packs){
 if(/^(?:https?:|data:|blob:)/.test(path))return path;
 const clean=path.replace(/^\/+/, '');
 const name=clean.split(/[?#]/,1)[0];
 if(origin&&Object.hasOwn(media,name))return origin.replace(/\/+$/,'')+'/'+media[name]+clean.slice(name.length);
 const pack=origin&&packs.find(p=>clean.startsWith(p.prefix));
 if(pack)return origin.replace(/\/+$/,'')+'/'+pack.path+clean.slice(pack.prefix.length);
 return(base.endsWith('/')?base:base+'/')+clean;
}
// The production build supplies immutable media URLs. Local builds use the site base.
export function siteUrl(path,base){
 return resolveAssetUrl(path,base??defaultBase,base===undefined?assetOrigin:'');
}
