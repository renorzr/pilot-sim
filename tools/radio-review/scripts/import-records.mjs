import{readFile}from'node:fs/promises';import{resolve}from'node:path';
import{ReviewStorage}from'../server/sqlite-storage.mjs';import{dataset}from'../server/main.mjs';import{validateReview}from'../web/review-model.js';
process.umask(0o077);const file=process.argv[2];if(!file)throw new Error('Pass the saved JSON export path');
const exported=JSON.parse(await readFile(file,'utf8'));
if(exported.schema!==1||exported.datasetVersion!==dataset.version||!Array.isArray(exported.records))throw new Error('Dataset version mismatch');
const checked=exported.records.map(record=>{const item=dataset.items.find(i=>i.id===record.id);if(!item)throw new Error('Unknown recording');const result=validateReview({...record,baseRevision:record.revision??record.baseRevision??0},item,dataset.version);if(result.errors.length)throw new Error(result.errors.join('; '));return{...result.value,revision:record.revision??1,updatedAt:record.updatedAt??new Date().toISOString()};});
const storage=new ReviewStorage(resolve(process.env.REVIEW_DATA_DIR||'/home/ubuntu/.local/share/pilot-sim/radio-review','reviews.sqlite'));
try{for(const record of checked){const key=`reviews/${dataset.version}/${record.id}.json`,current=await storage.get(key);if(current){if(JSON.parse(await current.text()).revision>=record.revision)continue;throw new Error('Existing local review must be reconciled manually');}await storage.put(key,JSON.stringify(record),{onlyIf:new Headers({'if-none-match':'*'})});}console.log(`Migrated ${checked.length} verified review records to local SQLite`);}finally{storage.close();}
