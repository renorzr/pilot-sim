#!/usr/bin/env node
// Kept for existing build recipes. Archived ground graphs are immutable.
process.env.PILOT_RUNWAY_AIRPORT='hongkong';
await import('./build-runway-ground.mjs');
