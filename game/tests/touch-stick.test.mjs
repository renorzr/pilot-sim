import test from 'node:test';
import assert from 'node:assert/strict';
import {touchStick} from '../src/sim/touch-stick.js';

const points=[[3,0],[10,.06],[20,.16],[30,.32],[40,.52],[50,.75],[60,1]];
function close(actual,expected){
 assert(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);
}

test('touch stick starts neutral and ignores up to three CSS pixels on each axis',()=>{
 for(const distance of [0,.5,2.99,3]){
  assert.deepEqual(touchStick(distance,-distance),{roll:0,pitch:0});
 }
});

test('both directions follow the fixed curve continuously, including fractional pixels',()=>{
 for(const sign of [-1,1]){
  for(const [px,value] of points){
   const {pitch,roll}=touchStick(px*sign,-px*sign);
   close(roll,sign*value);
   close(pitch,-sign*value);
   for(const offset of [-1e-8,1e-8])close(touchStick(sign*(px+offset),0).roll,sign*value);
  }
  for(let i=1;i<points.length;i++){
   const [a,low]=points[i-1],[b,high]=points[i];
   for(const t of [.25,.5,.75])close(touchStick(0,sign*(a+t*(b-a))).pitch,sign*(low+t*(high-low)));
  }
 }
});

test('diagonal travel, dead zone and saturation are independent per axis',()=>{
 assert.deepEqual(touchStick(40,-30),{roll:.52,pitch:-.32});
 assert.deepEqual(touchStick(-500,2),{roll:-1,pitch:0});
 assert.deepEqual(touchStick(20,80),{roll:.16,pitch:1});
 assert.deepEqual(touchStick(61,-61),{roll:1,pitch:-1});
});
