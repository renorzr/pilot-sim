import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const magic=[171,75,84,88,32,50,48,187,13,10,26,10];
// Sole byte-integrity gate for published aircraft atlases. Runtime binding,
// renderer sizing, UV geometry and disposal remain separate test assertions.
export function validateAircraftAtlas(bytes,record,size){
 assert.equal(bytes.length,record.bytes,'Atlas byte length');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256,'Atlas SHA-256');
 assert.deepEqual([...bytes.subarray(0,12)],magic,'KTX2 magic');
 assert.equal(bytes.readUInt32LE(20),+size,'KTX2 width');
 assert.equal(bytes.readUInt32LE(24),+size,'KTX2 height');
 assert.equal(bytes.readUInt32LE(40),Math.log2(+size)+1,'KTX2 mip count');
}
