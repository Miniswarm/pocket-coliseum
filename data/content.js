// All game content. Balance changes happen here only.
// A JS module rather than JSON so the browser needs no fetch() before the first frame.
//
// as = ticks between attacks, mv = ticks between steps (30 ticks = 1 s), rng = attack range in cells.
// ability.kind: strike | cleave | blast | heal | shield | rally | leap | summon
// ability.power: multiplier of the caster's atk (strike, cleave, blast, heal, shield),
//                attack-speed bonus (rally), or fraction of caster stats (summon, on death).

const u = (id, name, cost, role, traits, hp, atk, rng, as, mv, mana, kind, power) =>
  ({ id, name, cost, role, traits, hp, atk, rng, as, mv, ability: { mana, kind, power } });

export const UNITS = [
  u('squire',    'Pip Squire',      1, 'vanguard', ['bulwark', 'vital'],  650,  40, 1, 33, 12,  60, 'shield', 5),
  u('archer',    'Thimble Archer',  1, 'ranger',   ['keen', 'swift'],     450,  52, 4, 30, 14,  60, 'strike', 2.2),
  u('apprentice','Wick Apprentice', 1, 'mage',     ['arcane', 'swift'],   450,  42, 3, 33, 14,  50, 'blast',  2.7),
  u('pup',       'Burr Pup',        1, 'beast',    ['wild', 'fierce'],    560,  50, 1, 27,  8,   0, 'leap',   1.6),
  u('herbalist', 'Moss Herbalist',  1, 'support',  ['mender', 'vital'],   520,  34, 3, 33, 14,  40, 'heal',   6),

  u('knight',    'Tin Knight',      2, 'vanguard', ['bulwark', 'fierce'], 850,  58, 1, 33, 12,  70, 'cleave', 1.8),
  u('duelist',   'Paper Duelist',   2, 'blade',    ['keen', 'swift'],     650,  72, 1, 26,  9,  60, 'strike', 2.4),
  u('witch',     'Lantern Witch',   2, 'mage',     ['arcane', 'mender'],  620,  55, 3, 33, 14,  60, 'blast',  3.0),
  u('boar',      'Bramble Boar',    2, 'beast',    ['wild', 'vital'],     900,  55, 1, 33,  9,   0, 'summon', 0.4),

  u('hunter',    'Kite Hunter',     3, 'ranger',   ['keen', 'wild'],      650,  90, 4, 28, 13,  70, 'strike', 2.6),
  u('cleric',    'Bell Cleric',     3, 'support',  ['mender', 'bulwark'], 850,  45, 2, 33, 12,  60, 'heal',   7),
  u('dancer',    'Scissor Dancer',  3, 'blade',    ['swift', 'fierce'],   850,  88, 1, 24,  8,  60, 'cleave', 1.8),
  u('sorcerer',  'Ink Sorcerer',    3, 'mage',     ['arcane', 'keen'],    800,  80, 3, 33, 14,  70, 'blast',  3.2),

  u('warden',    'Oak Warden',      4, 'vanguard', ['bulwark', 'vital'], 1700,  85, 1, 33, 13,  80, 'shield', 6),
  u('wolf',      'Origami Wolf',    4, 'beast',    ['wild', 'swift'],    1100, 120, 1, 23,  7,   0, 'leap',   2.2),
  u('marksman',  'Gilded Marksman', 4, 'ranger',   ['fierce', 'keen'],    800, 140, 5, 30, 14,  80, 'strike', 3.0),

  u('dragon',    'Paper Dragon',    5, 'mage',     ['arcane', 'wild'],   1500, 120, 3, 30, 12,  90, 'blast',  3.2),
  u('queen',     'Stage Queen',     5, 'support',  ['mender', 'arcane'], 1200,  80, 3, 30, 13,  80, 'rally',  0.5),
];

export const UNIT = Object.fromEntries(UNITS.map(d => [d.id, d]));

// Bonuses at 2 and 4 UNIQUE units. `team: true` applies to everyone, otherwise only to carriers.
export const TRAITS = {
  bulwark: { name: 'Bulwark', stat: 'armor',   tiers: [25, 60],     team: false, text: '+armor' },
  vital:   { name: 'Vital',   stat: 'hpPct',   tiers: [0.20, 0.45], team: false, text: '+max health' },
  keen:    { name: 'Keen',    stat: 'crit',    tiers: [0.20, 0.45], team: false, text: '+critical chance' },
  swift:   { name: 'Swift',   stat: 'haste',   tiers: [0.20, 0.45], team: false, text: '+attack speed' },
  arcane:  { name: 'Arcane',  stat: 'power',   tiers: [0.30, 0.70], team: false, text: '+ability power' },
  wild:    { name: 'Wild',    stat: 'frenzy',  tiers: [0.15, 0.35], team: false, text: '+attack speed per kill' },
  fierce:  { name: 'Fierce',  stat: 'atkPct',  tiers: [0.20, 0.45], team: false, text: '+attack' },
  mender:  { name: 'Mender',  stat: 'regen',   tiers: [0.015, 0.03],team: true,  text: 'team heals each second' },
};

// `mods` are added to every player unit; `run` changes the run rules.
export const RELICS = [
  { id: 'loaded_dice',     name: 'Loaded Dice',     text: 'First reroll in each shop is free', run: { freeReroll: 1 } },
  { id: 'glass_crown',     name: 'Glass Crown',     text: '+25% attack, -15% health',          mods: { atkPct: 0.25, hpPct: -0.15 } },
  { id: 'interest_baron',  name: 'Interest Baron',  text: 'Interest cap rises to 8',           run: { interestCap: 8 } },
  { id: 'thick_cardboard', name: 'Thick Cardboard', text: 'Team +20 armor',                    mods: { armor: 20 } },
  { id: 'spring_boots',    name: 'Spring Boots',    text: 'Team moves much faster',            mods: { speed: 0.5 } },
  { id: 'quick_hands',     name: 'Quick Hands',     text: 'Team +15% attack speed',            mods: { haste: 0.15 } },
  { id: 'war_chest',       name: 'War Chest',       text: '+2 gold every round',               run: { income: 2 } },
  { id: 'spare_heart',     name: 'Spare Heart',     text: 'Gain one heart',                    run: { hearts: 1 } },
  { id: 'inkwell',         name: 'Mana Inkwell',    text: 'Team starts with 40 mana',          mods: { startMana: 40 } },
  { id: 'lucky_coin',      name: 'Lucky Coin',      text: 'Team +12% critical chance',         mods: { crit: 0.12 } },
  { id: 'front_row',       name: 'Front Row Seats', text: 'Front-line units +30% health',      mods: { frontHpPct: 0.30 } },
  { id: 'encore',          name: 'Encore',          text: 'Heal 15% on every kill',            mods: { killHeal: 0.15 } },
];

export const RELIC = Object.fromEntries(RELICS.map(r => [r.id, r]));

// Shop odds (percent) for cost tiers 1..5, indexed by battle number 1..10.
export const SHOP_ODDS = [
  [100, 0, 0, 0, 0], [80, 20, 0, 0, 0], [65, 30, 5, 0, 0], [50, 35, 15, 0, 0], [40, 35, 23, 2, 0],
  [30, 35, 28, 7, 0], [22, 30, 33, 13, 2], [18, 25, 32, 20, 5], [15, 20, 30, 27, 8], [10, 18, 30, 30, 12],
];

export const TUNING = {
  cols: 8, rows: 8,              // each side owns 4 rows; player is rows 4..7, row 4 is the front
  baseGold: 5, rerollCost: 2, benchSize: 8, hearts: 3, battles: 10,
  starMult: [1, 1.8, 3.2],
  // enemy strength per battle lives in data/curve.js
};
