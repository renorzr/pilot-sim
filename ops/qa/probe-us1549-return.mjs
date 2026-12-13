// Diagnostic sweep from the historical US1549 return-probe-config QA script.
import {createFlight, advanceFlight, stepFlaps, toggleGear, KT, FT, RAD} from '../../game/src/flight.js';
import {trimAlpha} from '../../game/src/sim/aerodynamics.js';
import {takeHistoricalControl, selectHistoricalTarget, historicalPilotInput} from '../../game/src/history/us1549.js';
import {eventRunways} from '../../game/src/history/event-world.js';
import {runwayGeometry} from '../../game/src/history/navigation.js';
import {writeFile} from 'node:fs/promises';
import {evidenceDirectory} from './run.mjs';

const runwayIds = ['LGA-22', 'LGA-13'];
const distances = [4500, 6000, 7500];
const [runwayFilter, distanceFilter] = process.argv.slice(2);
if ((runwayFilter && !runwayIds.includes(runwayFilter)) ||
    (distanceFilter && !distances.includes(Number(distanceFilter)))) {
  throw new Error('Usage: probe-us1549-return.mjs [LGA-22|LGA-13] [4500|6000|7500]');
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const report = [];
for (const id of runwayFilter ? [runwayFilter] : runwayIds) {
  const runway = eventRunways.find(item => item.airport + '-' + item.id === id);
  for (const distance of distanceFilter ? [Number(distanceFilter)] : distances) {
    const flight = createFlight(null, {levelId: 'history-us1549'});
    takeHistoricalControl(flight, {early: true});
    selectHistoricalTarget(flight, id);
    const samples = [];
    for (let tick = 0; tick < 40000 && !flight.result; tick++) {
      const position = runwayGeometry(flight, runway);
      const height = flight.y - runway.elevationM;
      if (position.distance < distance && position.along < 0) {
        if (!flight.gear) toggleGear(flight);
        if (flight.flaps < 3 && flight.speed * KT < [229, 199, 184][flight.flaps]) stepFlaps(flight);
      }
      let input = historicalPilotInput(flight, {approach: flight.flapPosition > 0.01});
      if (height < 18 && position.along < runway.length && Math.abs(position.cross) < 100) {
        const sink = -Math.max(0.7, Math.min(2, height * 0.15));
        const pitch = Math.min(0.20, trimAlpha(flight) + Math.atan2(sink, flight.airData.horizontal) +
          (sink - flight.verticalSpeed) * 0.008);
        input.pitch = clamp((pitch - flight.pitch) * 3.2 - flight.pitchRate * 2, -1, 1);
      }
      if (flight.historical.alternate) {
        const heading = Math.atan2(Math.sin(flight.yaw - runway.heading), Math.cos(flight.yaw - runway.heading));
        input = {brake: true, steer: clamp(-position.cross * 0.04 - heading * 4 - flight.yawRate * 3, -1, 1)};
      }
      advanceFlight(flight, input, 0.01);
      if (tick % 1500 === 0) {
        samples.push({seconds: flight.time, heightFt: height * FT, speedKt: flight.speed * KT,
          along: position.along, cross: position.cross, pitchDeg: flight.pitch / RAD, rollDeg: flight.roll / RAD});
      }
    }
    report.push({id, distance, seconds: flight.time, result: flight.result, touchdown: flight.historical.alternate?.touchdown, samples,
      position: runwayGeometry(flight, runway)});
  }
}
const output = await evidenceDirectory('us1549-return-probe');
await writeFile(output + '/us1549-return.json', JSON.stringify(report, null, 2) + '\n');
