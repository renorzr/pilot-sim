import {readFile} from 'node:fs/promises';
import {prepareRecordedAirport} from '../../game/src/replay/recorded-airports.js';
const load=id=>prepareRecordedAirport(id,path=>readFile(new URL('../../public/'+path,import.meta.url)));
export const HONGKONG_2010=await load('hongkong-2010-v1');
export const HONGKONG_LEGACY=await load('hongkong-legacy-v1');
export const HONGKONG_V2=await load('hongkong-legacy-v2');
export const HONGKONG_V3=await load('hongkong-legacy-v3');
export const HONGKONG_2010_LEGACY=await load('hongkong-2010-legacy-v1');
export const hongkongLayout=id=>[HONGKONG_2010,HONGKONG_LEGACY,HONGKONG_V2,HONGKONG_V3,HONGKONG_2010_LEGACY].find(a=>a.data.layoutId===id).data;
