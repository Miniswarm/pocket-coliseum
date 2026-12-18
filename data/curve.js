// Enemy strength per battle 1..10. budget = gold-equivalent of the enemy team, mult = stat multiplier.
// Written by sim/calibrate.js from 300 bot games; B7, B9, B10 mult nudged up by hand after
// harness-output-2.json (bot champion rate 44%, players who position well will do better still).
export const CURVE = [
  { budget: 2, mult: 1.16 },
  { budget: 6, mult: 1 },
  { budget: 8, mult: 1 },
  { budget: 16, mult: 1 },
  { budget: 16, mult: 1 },
  { budget: 19, mult: 1 },
  { budget: 22, mult: 1.03 },
  { budget: 32, mult: 1 },
  { budget: 32, mult: 1.04 },
  { budget: 56, mult: 1.07 },
];
