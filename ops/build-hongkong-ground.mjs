#!/usr/bin/env node
// Kept for existing build recipes. Archived ground graphs are immutable.
import {standDirectory} from './lib/hongkong-outputs.mjs';
import {finishGenerated} from './lib/generated-file.mjs';
process.env.PILOT_RUNWAY_AIRPORT='hongkong';
await import('./build-runway-ground.mjs');
if(!process.argv.includes('--check'))await finishGenerated([standDirectory]);
