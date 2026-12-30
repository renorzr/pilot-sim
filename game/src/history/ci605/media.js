import voices from './voice-assets.json' with {type:'json'};

export const ci605Clip=(id,language)=>voices.clips[language][id.slice('ci605-'.length)];
