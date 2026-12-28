// Only game-owned identifiers pass through here. Never take text from
// controls, logs, thrown values, URLs or storage.
export const id=v=>typeof v==='string'&&v.length<=48&&/^[a-zA-Z0-9_.:-]+$/.test(v)?v:null;
export const number=v=>Number.isFinite(v)?v:null;
export const metres=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
