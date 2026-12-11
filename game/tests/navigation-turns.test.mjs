import test from 'node:test';
import assert from 'node:assert/strict';
import {lateralFixture} from './lateral-fixture.mjs';
import {navigationTurn} from '../src/missions/navigation-turns.js';
import {advanceAirlineNavigation} from '../src/missions/airline-navigation.js';

test('required turn space includes speed, wind and model roll capability; no truncated lead is called feasible',()=>{
 const s=lateralFixture(),n=s.airline.navigation;s.speed=s.airData.horizontal=s.airData.groundSpeed=70;s.airData.wind={x:0,z:0};const slow=navigationTurn(s,n);s.speed=s.airData.horizontal=s.airData.groundSpeed=120;const fast=navigationTurn(s,n);
 assert(fast.requiredLead>slow.requiredLead);assert.equal(fast.lead,fast.requiredLead);assert(fast.rollSeconds>0);assert(fast.path.length>20);
 n.points[1].x=1000;const short=navigationTurn(s,n);assert(!short.feasible);assert.equal(short.lead,0);assert.equal(short.reason,'insufficient-turn-space');assert(short.requiredLead>1000);
 n.points[0].flyOver=true;assert.equal(navigationTurn(s,n).lead,0);
});
test('specified long turn is preserved and classified separately from a short fly-by',()=>{
 const s=lateralFixture({angle:90,turn:'left'}),turn=navigationTurn(s,s.airline.navigation);assert.equal(turn.direction,-1);assert(Math.abs(turn.angle-1.5*Math.PI)<1e-6);assert(!turn.feasible);assert.equal(turn.reason,'directed-long-turn');assert.equal(turn.lead,0);
});
test('starting a transition is separate from passing a fix and from activating its next leg',()=>{
 const s=lateralFixture(),n=s.airline.navigation,lead=navigationTurn(s,n).lead;
 s.z=n.points[0].z+lead-1;advanceAirlineNavigation(s,.02);assert(n.transition);assert.equal(n.index,0);assert.deepEqual(n.visited,[]);assert.equal(n.captures.length,0);
});
test('fly-over requires a real forward gate crossing within its waypoint neighbourhood',()=>{
 const s=lateralFixture({flyOver:true}),n=s.airline.navigation;s.z=n.points[0].z+100;advanceAirlineNavigation(s,.02);assert(!n.transition);assert.equal(n.index,0);
 s.x=500;s.z=n.points[0].z-10;advanceAirlineNavigation(s,.02);assert.equal(n.index,0);assert.equal(n.captures.length,0);
});

test('adjacent individually feasible turns cannot spend the same short segment twice',()=>{
 const s=lateralFixture(),n=s.airline.navigation;s.speed=s.airData.horizontal=s.airData.groundSpeed=80;s.airData.wind={x:0,z:0};const b=n.points[0];n.points[1]={x:2500,z:b.z,alt:5000};n.points.push({x:2500,z:b.z+10000,alt:5000});const turn=navigationTurn(s,n);assert(turn.requiredLead<2500*.8);assert(turn.nextLead>0);assert(!turn.feasible);assert.equal(turn.reason,'overlapping-transitions');assert.equal(turn.lead,0);
});
test('replanning after the tangent entry cannot pretend the original turn is still flyable',()=>{
 const s=lateralFixture(),n=s.airline.navigation;s.z=n.points[0].z+50;const turn=navigationTurn(s,n);assert(!turn.feasible);assert.equal(turn.reason,'turn-entry-already-passed');assert.equal(turn.lead,0);advanceAirlineNavigation(s,.02);assert(n.unflyable);assert(!n.transition);assert.deepEqual(n.visited,[]);
});
