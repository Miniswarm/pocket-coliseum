// UI shell: draws the run state and turns input into sim/game.js calls. No game rules live here.
import { UNIT, TRAITS, RELIC, TUNING } from '../data/content.js';
import {
  newRun, buy, sell, place, reroll, rerollCost, takeRelic, teamCap, deployRows, income,
  sellValue, enemyTeam, boardPieces, battleSetup, finishBattle, score,
} from '../sim/game.js';
import { createBattle, activeTraits } from '../sim/battle.js';
import { PAL, COST_COLOR, box, card, text, wrap, drawUnit } from './art.js';
import { unlock, play, toggleMute } from './audio.js';
import { crowdRequest, CROWD_GOLD } from '../sim/crowd.js';

const W = 1280, H = 800;
const CELL = 64, BX = 384, BY = 68;          // board
const BENCH_Y = 592;
const SHOP_X = 245, SHOP_Y = 670, SHOP_W = 150, SHOP_H = 118;

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
let view = { scale: 1, ox: 0, oy: 0, w: W, h: H, dpr: 1 };

let screen = 'title';     // title | prep | battle | result | over
let run = null;
let fightState = null;    // { sim, show: Map, acc, endTimer }
let speed = 1, paused = false;
let hot = [];             // clickable regions, rebuilt every frame
let mouse = { x: 0, y: 0 };
let drag = null;          // { uid, sx, sy, moved }
let hover = null;         // { id, star } for the info panel
let selected = null;      // uid
let toast = { msg: '', t: 0 };
let particles = [], floats = [];
let clock = 0;
let shake = 0;
const coarse = window.matchMedia('(pointer: coarse)').matches;   // phone or tablet: no hover, no keys

const store = {
  get best() { try { return Number(localStorage.getItem('pc.best')) || 0; } catch { return 0; } },
  set best(v) { try { localStorage.setItem('pc.best', String(v)); } catch { /* private mode */ } },
  get played() { try { return localStorage.getItem('pc.played') === '1'; } catch { return false; } },
  markPlayed() { try { localStorage.setItem('pc.played', '1'); } catch { /* private mode */ } },
  get encore() { try { return Number(localStorage.getItem('pc.encore')) || 0; } catch { return 0; } },
  set encore(v) { try { localStorage.setItem('pc.encore', String(v)); } catch { /* private mode */ } },
};

let encore = store.encore;   // chosen difficulty tier, 0..unlocked
let unlocked = encore;
let shared = false;
let muted = false;
const doMute = () => { muted = toggleMute(); say(muted ? 'Sound off' : 'Sound on'); };

function share() {
  const url = `${location.origin}${location.pathname}?seed=${run.seed}${run.encore ? `&enc=${run.encore}` : ''}${run.opening ? '&open=1' : ''}`;
  const how = run.champion ? 'I took the crown' : `I won ${run.wins} battle${run.wins === 1 ? '' : 's'}`;
  const msg = `${how} in Pocket Coliseum (score ${score(run)}). Same seed, beat me: ${url}`;
  const manual = () => window.prompt('Copy your challenge:', msg);
  if (navigator.clipboard) navigator.clipboard.writeText(msg).then(() => { shared = true; }, manual);
  else manual();
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const scale = Math.min(w / W, h / H);
  view = { scale, ox: (w - W * scale) / 2, oy: (h - H * scale) / 2, w, h, dpr };
}

const say = msg => { toast = { msg, t: 2 }; };
const cellXY = (col, row) => ({ x: BX + col * CELL + CELL / 2, y: BY + row * CELL + CELL / 2 });
const benchList = () => run.owned.filter(p => !p.pos);
const inside = (p, x, y, w, h) => p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;

// ---------- actions ----------

let linkSeed = Number(new URLSearchParams(location.search).get('seed'));

function startRun() {
  const asked = linkSeed;
  linkSeed = 0;
  const seed = asked > 0 ? Math.floor(asked) : 1 + Math.floor(Math.random() * 999999);
  // A challenge link replays the sender's tier and opening shop, not the local settings.
  const q = new URLSearchParams(location.search);
  const tier = asked > 0 ? Math.min(20, Math.max(0, Math.floor(Number(q.get('enc')) || 0))) : encore;
  const opening = asked > 0 ? q.get('open') === '1' : !store.played;
  run = newRun(seed, { firstRun: opening, encore: tier });
  run.opening = opening;
  shared = false;
  if (!(asked > 0)) store.markPlayed();
  selected = null; particles = []; floats = [];
  screen = 'prep';
}

// Convenience: a bought unit walks onto the board if there is room. The player can drag it after.
function autoDeploy() {
  const columns = [3, 4, 2, 5, 1, 6, 0, 7];
  for (const p of benchList()) {
    if (boardPieces(run).length >= teamCap(run)) return;
    const rows = deployRows(run);
    const order = UNIT[p.id].rng > 1 ? [...rows].reverse() : rows;
    const free = order.flatMap(row => columns.map(col => ({ col, row })))
      .find(c => !run.owned.some(o => o.pos && o.pos.col === c.col && o.pos.row === c.row));
    if (free) place(run, p.uid, free);
  }
}

function doBuy(i) {
  const id = run.shop[i];
  if (!id) return;
  const stars = () => run.owned.reduce((n, p) => n + p.star - 1, 0);
  const before = stars();
  if (!buy(run, i)) {
    say(run.gold < UNIT[id].cost ? 'Not enough gold' : 'Bench is full');
    play('no');
    return;
  }
  autoDeploy();
  if (stars() > before) { play('star'); say(`${UNIT[id].name} starred up!`); }
  else play('buy');
}

function doReroll() {
  if (reroll(run)) play('place');
  else { say('Not enough gold'); play('no'); }
}

function doSell(uid) {
  if (sell(run, uid)) { play('sell'); if (selected === uid) selected = null; }
}

function startBattle() {
  if (screen !== 'prep' || run.relicChoices) return;
  // No units and nothing affordable would leave the run stuck, so hand out a free one.
  if (!run.owned.length && !run.shop.some(id => id && UNIT[id].cost <= run.gold)) {
    run.owned.push({ uid: run.nextUid++, id: 'squire', star: 1, pos: null });
    autoDeploy(); say('A squire volunteers'); play('buy'); return;
  }
  if (!boardPieces(run).length) { say('Put at least one unit on the stage'); play('no'); return; }
  const { player, enemy, opts } = battleSetup(run);
  fightState = { sim: createBattle(player, enemy, opts), show: new Map(), dmg: new Map(), acc: 0, endTimer: 1.1, intro: 0.6 };
  drag = null; selected = null; paused = false; toast.t = 0;
  screen = 'battle';
}

function continueRun() {
  const won = fightState.sim.winner === 0;
  const cap = teamCap(run);
  const tip = won && crowdPleased();
  if (tip) run.gold += CROWD_GOLD;
  finishBattle(run, won);
  fightState = null; particles = []; floats = [];
  if (tip && !run.over) say(`The crowd tosses you ${CROWD_GOLD} gold`);
  if (!run.over && teamCap(run) > cap && benchList().length) { autoDeploy(); say('New team slot filled'); }
  if (run.over) {
    if (score(run) > store.best) store.best = score(run);
    if (run.champion && run.encore === unlocked) {
      unlocked = encore = Math.min(20, run.encore + 1);
      store.encore = unlocked;
    }
    screen = 'over';
  } else screen = 'prep';
}

const cycleSpeed = () => { speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; };

// ---------- battle presentation ----------

function shown(u) {
  let v = fightState.show.get(u.uid);
  if (!v) {
    v = { ...cellXY(u.col, u.row), flash: 0, lx: 0, ly: 0 };
    fightState.show.set(u.uid, v);
  }
  return v;
}

function burst(x, y, color, n) {
  for (let i = 0; i < n && particles.length < 160; i++) {
    const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 120;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, t: 0.5 + Math.random() * 0.4, color, r: Math.random() * 6 });
  }
}

function floatText(x, y, str, color, size = 16) {
  if (floats.length >= 60) return;
  const at = slot => ({ x: x + [0, -28, 28][slot % 3], y: y - 20 - 19 * Math.floor(slot / 3) });
  const taken = p => floats.some(f => f.t > 0.25 && Math.abs(f.x - p.x) < 26 && Math.abs(f.y - p.y) < 16);
  let slot = 0;
  while (slot < 11 && taken(at(slot))) slot++;
  floats.push({ ...at(slot), str, color, size, t: 0.8 });
}

function handle(e) {
  const byId = id => fightState.sim.units.find(u => u.uid === id);
  if (e.type === 'hit') {
    const a = byId(e.from), b = byId(e.to);
    fightState.dmg.set(e.from, (fightState.dmg.get(e.from) || 0) + e.amount);
    const va = shown(a), vb = shown(b);
    vb.flash = 0.1;
    const dx = vb.x - va.x, dy = vb.y - va.y, len = Math.hypot(dx, dy) || 1;
    if (a.rng <= 1) { va.lx = (dx / len) * 18; va.ly = (dy / len) * 18; }
    else if (particles.length < 160) particles.push({ x: va.x, y: va.y - 12, vx: dx / 0.15, vy: dy / 0.15, t: 0.15, color: PAL.paper, r: 5, flat: true });
    floatText(vb.x, vb.y, String(e.amount), e.kind === 'crit' ? PAL.gold : e.kind === 'ability' ? '#cfe3ff' : PAL.paper, e.kind === 'crit' ? 22 : 15);
    if (e.kind === 'crit') shake = Math.max(shake, 0.1);
    play('hit');
  } else if (e.type === 'heal') {
    const v = shown(byId(e.uid));
    floatText(v.x, v.y, `+${e.amount}`, '#a8e08a', 14);
  } else if (e.type === 'dodge') {
    const v = shown(byId(e.uid));
    floatText(v.x, v.y, 'miss', PAL.paperDim, 13);
  } else if (e.type === 'cast') {
    const v = shown(byId(e.uid));
    burst(v.x, v.y - 10, PAL.gold, 10);
    play('cast');
  } else if (e.type === 'death') {
    const v = shown(byId(e.uid));
    burst(v.x, v.y, PAL.paper, 16);
    shake = 0.2;
    play('death');
  }
}

function update(dt) {
  clock += dt;
  toast.t -= dt;
  shake = Math.max(0, shake - dt);
  for (const p of particles) {
    p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (!p.flat) p.vy += 260 * dt;
  }
  particles = particles.filter(p => p.t > 0);
  for (const f of floats) { f.t -= dt; f.y -= 34 * dt; }
  floats = floats.filter(f => f.t > 0);

  if (screen !== 'battle' || paused) return;
  const { sim } = fightState;
  if (fightState.intro > 0) { fightState.intro -= dt; return; }
  if (sim.winner === null) {
    fightState.acc += dt * 30 * speed;
    while (fightState.acc >= 1 && sim.winner === null) {
      fightState.acc -= 1;
      for (const e of sim.step()) handle(e);
    }
  } else {
    fightState.endTimer -= dt;
    if (fightState.endTimer <= 0) { screen = 'result'; play(sim.winner === 0 ? 'win' : 'lose'); }
  }
  const k = Math.min(1, dt * 12 * speed);
  for (const u of sim.units) {
    const v = shown(u), target = cellXY(u.col, u.row);
    v.x += (target.x - v.x) * k;
    v.y += (target.y - v.y) * k;
    v.lx *= 1 - k; v.ly *= 1 - k;
    v.flash -= dt;
  }
}

// ---------- drawing ----------

function region(x, y, w, h, props) { hot.push({ x, y, w, h, ...props }); }

function button(label, x, y, w, h, onClick, fill = PAL.gold, size = 20) {
  const over = inside(mouse, x, y, w, h);
  card(ctx, x, y - (over ? 2 : 0), w, h, fill);
  text(ctx, label, x + w / 2, y + h / 2 - (over ? 2 : 0), size, PAL.ink, 'center', 700);
  region(x, y, w, h, { onClick });
}

function backdrop() {
  const { w, h, dpr, scale, ox, oy } = view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAL.night;
  ctx.fillRect(0, 0, w, h);
  // curtains fill whatever the 16:10 stage does not, on any aspect ratio
  const drape = Math.max(60, ox + 20);
  for (const left of [true, false]) {
    for (let i = 0; i * 36 < drape; i++) {
      ctx.fillStyle = i % 2 ? PAL.curtain : PAL.curtainDark;
      const x = left ? i * 36 : w - (i + 1) * 36;
      if (ox > 20 || i < 1) ctx.fillRect(x, 0, 36, h);
    }
  }
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
}

function drawBoard() {
  card(ctx, BX - 12, BY - 12, CELL * 8 + 24, CELL * 8 + 24, '#8a6340', 12);
  const rows = deployRows(run);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 ? PAL.wood : PAL.woodDark;
      ctx.fillRect(BX + c * CELL, BY + r * CELL, CELL, CELL);
      if (drag && rows.includes(r)) box(ctx, BX + c * CELL + 4, BY + r * CELL + 4, CELL - 8, CELL - 8, 8, 'rgba(63,143,138,0.35)', PAL.teal);
    }
  }
  ctx.fillStyle = 'rgba(43,34,51,0.35)';
  ctx.fillRect(BX, BY + CELL * 4 - 1, CELL * 8, 3);
  const light = ctx.createRadialGradient(BX + CELL * 4, BY + CELL * 4, 60, BX + CELL * 4, BY + CELL * 4, CELL * 6);
  light.addColorStop(0, 'rgba(255,226,160,0.20)');
  light.addColorStop(1, 'rgba(30,14,28,0.34)');
  ctx.fillStyle = light;
  ctx.fillRect(BX, BY, CELL * 8, CELL * 8);
  if (drag?.moved && !rows.includes(6)) text(ctx, 'This row opens at battle 6', BX + CELL * 4, BY + CELL * 6.5, 16, PAL.paper, 'center', 700);
}

function healthBar(x, y, u) {
  const w = 44;
  box(ctx, x - w / 2, y - 44, w, 6, 3, 'rgba(0,0,0,0.55)');
  box(ctx, x - w / 2, y - 44, w * Math.max(0, u.hp / u.maxHp), 6, 3, u.side === 0 ? '#8ed06a' : '#e8705a');
  if (u.shield > 0) box(ctx, x - w / 2, y - 44, Math.min(w, w * u.shield / u.maxHp), 3, 1, '#cfe3ff');
  if (u.manaMax) box(ctx, x - w / 2, y - 37, w * Math.min(1, u.mana / u.manaMax), 3, 1, '#7fb2ff');
}

function drawPrepUnits() {
  for (const e of enemyTeam(run.seed, run.battle)) {
    const p = cellXY(e.col, e.row);
    drawUnit(ctx, e.id, p.x, p.y, 62, { side: 1, star: e.star });
    region(p.x - 32, p.y - 32, 64, 64, { info: e });
  }
  for (const u of run.owned.filter(p => p.pos)) {
    if (drag?.uid === u.uid && drag.moved) continue;
    const p = cellXY(u.pos.col, u.pos.row);
    if (selected === u.uid) box(ctx, p.x - 30, p.y - 30, 60, 60, 8, null, PAL.gold, 3);
    drawUnit(ctx, u.id, p.x, p.y, 62, { star: u.star, bob: Math.sin(clock * 2.5 + u.uid) * 1.5 });
    region(p.x - 32, p.y - 32, 64, 64, { info: u, uid: u.uid });
  }
}

function drawBench() {
  const list = benchList();
  for (let i = 0; i < TUNING.benchSize; i++) {
    const x = BX + i * CELL, u = list[i];
    box(ctx, x + 3, BENCH_Y + 3, CELL - 6, CELL - 6, 8, 'rgba(243,233,210,0.16)', u && selected === u.uid ? PAL.gold : null, 3);
    if (!u || (drag?.uid === u.uid && drag.moved)) continue;
    drawUnit(ctx, u.id, x + CELL / 2, BENCH_Y + CELL / 2, 56, { star: u.star });
    region(x, BENCH_Y, CELL, CELL, { info: u, uid: u.uid });
  }
}

function drawShop() {
  for (let i = 0; i < 5; i++) {
    const x = SHOP_X + i * (SHOP_W + 10), id = run.shop[i];
    if (!id) { box(ctx, x, SHOP_Y, SHOP_W, SHOP_H, 8, 'rgba(243,233,210,0.08)'); continue; }
    const d = UNIT[id], afford = run.gold >= d.cost;
    const over = inside(mouse, x, SHOP_Y, SHOP_W, SHOP_H);
    const y = SHOP_Y - (over && afford ? 4 : 0);
    card(ctx, x, y, SHOP_W, SHOP_H, afford ? PAL.paper : PAL.paperDim);
    box(ctx, x, y, SHOP_W, 8, [8, 8, 0, 0], COST_COLOR[d.cost - 1]);
    drawUnit(ctx, id, x + 38, y + 54, 58, {});
    text(ctx, `${d.cost}g`, x + SHOP_W - 12, y + 26, 20, PAL.ink, 'right', 700);
    d.traits.forEach((t, k) => text(ctx, TRAITS[t].name, x + 72, y + 50 + k * 18, 13, PAL.curtain));
    text(ctx, d.name, x + SHOP_W / 2, y + 100, 15, PAL.ink, 'center', 700);
    text(ctx, String(i + 1), x + 10, y + 22, 12, '#8d8577');
    const owned = run.owned.filter(p => p.id === id && p.star === 1).length;
    if (owned === 2) box(ctx, x - 2, y - 2, SHOP_W + 4, SHOP_H + 4, 10, null, PAL.gold, 3 + Math.sin(clock * 6));
    region(x, SHOP_Y, SHOP_W, SHOP_H, { info: { id, star: 1 }, onClick: () => doBuy(i) });
  }
  const cost = rerollCost(run);
  button(cost ? `Reroll ${cost}g` : 'Reroll free', 1052, SHOP_Y + 34, 150, 48, doReroll, PAL.paper, 17);
  if (drag?.moved) {
    const u = run.owned.find(p => p.uid === drag.uid);
    box(ctx, SHOP_X - 8, SHOP_Y - 6, 800, SHOP_H + 12, 10, 'rgba(180,80,60,0.88)', PAL.paper);
    if (u) text(ctx, `Drop here to sell for ${sellValue(u)}g`, SHOP_X + 392, SHOP_Y + SHOP_H / 2, 26, PAL.paper, 'center', 700);
  }
}

function drawTopBar() {
  card(ctx, 16, 8, 1248, 38);
  const label = run.battle === TUNING.battles ? 'Final: the Champion' : `Battle ${run.battle} of ${TUNING.battles}`;
  if (run.encore) text(ctx, `Encore ${run.encore}`, 1130, 28, 14, PAL.curtain, 'right', 700);
  text(ctx, label, 32, 27, 19, PAL.ink, 'left', 700);
  const lost = screen === 'result' && fightState.sim.winner !== 0 ? 1 : 0;
  text(ctx, '♥'.repeat(Math.max(0, run.hearts - lost)), 270, 28, 24, PAL.rust);
  text(ctx, `${run.gold} gold`, 400, 27, 19, '#8a5f10', 'left', 700);
  text(ctx, `next round +${income({ ...run, gold: run.gold })}`, 510, 28, 13, '#6a5f50');
  text(ctx, `Team ${boardPieces(run).length}/${teamCap(run)}`, 700, 27, 17);
  const streak = run.streak > 1 ? `${run.streak} wins in a row` : run.streak < -1 ? `${-run.streak} losses in a row` : '';
  text(ctx, streak, 830, 27, 14, PAL.curtain);
  text(ctx, `seed ${run.seed}`, 1248, 28, 13, '#6a5f50', 'right');
}

function drawLeftPanel() {
  card(ctx, 16, 56, 340, 520);
  text(ctx, 'Synergies', 32, 80, 19, PAL.ink, 'left', 700);
  const traits = Object.entries(activeTraits(boardPieces(run)))
    .sort((a, b) => b[1].tier - a[1].tier || b[1].count - a[1].count);
  traits.slice(0, 8).forEach(([id, { count, tier }], i) => {
    const y = 108 + i * 30;
    box(ctx, 30, y - 11, 26, 22, 5, tier ? PAL.gold : PAL.paperDim);
    text(ctx, String(count), 43, y, 14, PAL.ink, 'center', 700);
    text(ctx, TRAITS[id].name, 66, y, 15, PAL.ink, 'left', tier ? 700 : 500);
    text(ctx, tier === 2 ? TRAITS[id].text : `${TRAITS[id].text} at ${tier ? 4 : 2}`, 160, y, 12, '#6a5f50');
  });
  if (!traits.length) wrap(ctx, 'Field two different units that share a trait to wake a bonus.', 32, 110, 300, 14, '#6a5f50');
  text(ctx, 'Relics', 32, 364, 19, PAL.ink, 'left', 700);
  if (!run.relics.length) wrap(ctx, 'You pick one after battles 3, 6 and 9.', 32, 392, 300, 14, '#6a5f50');
  run.relics.forEach((r, i) => {
    text(ctx, RELIC[r].name, 32, 392 + i * 56, 15, PAL.curtain, 'left', 700);
    wrap(ctx, RELIC[r].text, 32, 412 + i * 56, 306, 13);
  });
}

const ABILITY = {
  strike: 'Heavy blow on its target.', cleave: 'Hits every adjacent enemy.', blast: 'Explodes around its target.',
  heal: 'Heals the most hurt ally.', shield: 'Raises a shield on itself.', rally: 'Speeds up the whole team.',
  leap: 'Opens by leaping onto the farthest enemy.', summon: 'Leaves a pup behind when it falls.',
};

function drawInfoPanel() {
  card(ctx, 924, 56, 340, 330);
  const sel = selected != null ? run.owned.find(p => p.uid === selected) : null;
  const unit = hover || sel;
  if (!unit && screen !== 'prep') {
    text(ctx, 'Curtain up', 940, 80, 19, PAL.ink, 'left', 700);
    wrap(ctx, coarse ? 'Tap a fighter to inspect it. The buttons below change speed and pause.' : 'Hover a fighter to inspect it. F changes speed, Space pauses.', 940, 112, 308, 15);
    return;
  }
  if (!unit) {
    text(ctx, 'How to play', 940, 80, 19, PAL.ink, 'left', 700);
    let y = 112;
    for (const line of [
      'Buy units below. Three of a kind merge into a stronger star.',
      'Drag units to arrange your half. Sturdy ones go in front.',
      'The enemy is shown across the stage. Plan, then raise the curtain.',
      coarse ? 'Tap a shop card to buy. Tap your unit to sell it, or drag it onto the shop.' : 'Keys: 1-5 buy, R reroll, E sell, Space fight, F speed, M mute.',
    ]) y += wrap(ctx, line, 940, y, 308, 15) + 14;
    return;
  }
  const d = UNIT[unit.id], m = TUNING.starMult[unit.star - 1];
  drawUnit(ctx, d.id, 976, 112, 80, { star: unit.star });
  text(ctx, d.name, 1030, 90, 20, PAL.ink, 'left', 700);
  text(ctx, `${d.role}, ${d.cost}g`, 1030, 116, 14, '#6a5f50');
  text(ctx, `Health ${Math.round(d.hp * m)}    Attack ${Math.round(d.atk * m)}    Range ${d.rng}`, 940, 182, 15);
  wrap(ctx, ABILITY[d.ability.kind], 940, 212, 308, 15, PAL.curtain);
  d.traits.forEach((t, i) => text(ctx, `${TRAITS[t].name}: ${TRAITS[t].text} (2 / 4)`, 940, 264 + i * 24, 14));
  if (sel && !hover && screen === 'prep') button(`Sell ${sellValue(sel)}g`, 940, 322, 140, 42, () => doSell(sel.uid), PAL.paperDim, 16);
}

function drawFight() {
  const { sim } = fightState;
  const order = sim.units.filter(u => u.hp > 0).sort((a, b) => shown(a).y - shown(b).y);
  for (const u of order) {
    const v = shown(u), x = v.x + v.lx, y = v.y + v.ly;
    drawUnit(ctx, u.id, x, y, 62, { side: u.side, star: u.star, flash: v.flash, bob: Math.sin(clock * 8 + u.uid) * 1.2, small: u.summoned });
    healthBar(x, y, u);
    region(x - 32, y - 32, 64, 64, { info: u });
  }
  card(ctx, BX - 12, 620, CELL * 8 + 24, 124);
  [['Your troupe', 0, '#8ed06a'], ['Rivals', 1, '#e8705a']].forEach(([label, side, color], i) => {
    const team = sim.units.filter(u => u.side === side && !u.summoned);
    const max = team.reduce((n, u) => n + u.maxHp, 0) || 1;
    const hp = sim.units.filter(u => u.side === side).reduce((n, u) => n + Math.max(0, u.hp), 0);
    const y = 654 + i * 52;
    text(ctx, label, BX + 8, y, 17, PAL.ink, 'left', 700);
    box(ctx, BX + 130, y - 10, 366, 20, 8, 'rgba(0,0,0,0.25)');
    if (hp > 0) box(ctx, BX + 130, y - 10, 366 * Math.min(1, hp / max), 20, 8, color);
  });
  button(`Speed ${speed}x`, 960, 420, 130, 44, cycleSpeed, PAL.paper, 17);
  button(paused ? 'Resume' : 'Pause', 1106, 420, 130, 44, () => { paused = !paused; }, PAL.paper, 17);
}

function drawCurtain() {
  const half = CELL * 4 * Math.max(0, fightState.intro / 0.6);
  if (half <= 0) return;
  for (const x of [BX, BX + CELL * 8 - half]) {
    ctx.fillStyle = PAL.curtain;
    ctx.fillRect(x, BY, half, CELL * 8);
    ctx.fillStyle = PAL.curtainDark;
    for (let i = 12; i < half; i += 32) ctx.fillRect(x + i, BY, Math.min(12, half - i), CELL * 8);
  }
}

function drawEffects() {
  for (const p of particles) {
    ctx.fillStyle = p.color;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r + p.t * 9);
    ctx.fillRect(-4, -3, 8, 6);
    ctx.restore();
  }
  for (const f of floats) {
    ctx.globalAlpha = Math.min(1, f.t * 2.5);
    text(ctx, f.str, f.x + 1, f.y + 2, f.size, PAL.ink, 'center', 700);
    text(ctx, f.str, f.x, f.y, f.size, f.color, 'center', 700);
    ctx.globalAlpha = 1;
  }
}

function veil() {
  hot = [];   // nothing under a dialog is clickable
  hover = null;
  ctx.fillStyle = 'rgba(30,22,38,0.75)';
  ctx.fillRect(-2000, -2000, W + 4000, H + 4000);
}

function drawRelicPick() {
  veil();
  text(ctx, 'Choose a relic', W / 2, 200, 40, PAL.paper, 'center', 700);
  run.relicChoices.forEach((id, i) => {
    const x = 250 + i * 270, over = inside(mouse, x, 280, 240, 220);
    const y = over ? 272 : 280;
    card(ctx, x, y, 240, 220, PAL.paper, 12);
    text(ctx, RELIC[id].name, x + 120, y + 50, 21, PAL.curtain, 'center', 700);
    wrap(ctx, RELIC[id].text, x + 120, y + 110, 200, 17, PAL.ink, 'center');
    region(x, 280, 240, 220, { onClick: () => { takeRelic(run, id); play('star'); } });
  });
}

function crowdPleased() {
  const { sim, dmg } = fightState;
  return crowdRequest(run.seed, run.battle).met({
    units: sim.units, ticks: sim.tick, dmg, board: boardPieces(run), cap: teamCap(run),
  });
}

function drawCrowd() {
  card(ctx, 960, 502, 276, 80);
  text(ctx, 'The crowd wants...', 974, 518, 14, PAL.curtain, 'left', 700);
  text(ctx, `+${CROWD_GOLD}g`, 1222, 518, 14, '#8a5f10', 'right', 700);
  wrap(ctx, crowdRequest(run.seed, run.battle).text, 974, 540, 250, 13);
}

function drawResult() {
  veil();
  const won = fightState.sim.winner === 0;
  card(ctx, 420, 250, 440, 280, PAL.paper, 14);
  text(ctx, won ? 'Victory!' : 'Defeat', W / 2, 320, 48, won ? PAL.teal : PAL.rust, 'center', 700);
  const note = won ? 'The crowd throws paper roses.' : run.hearts > 1 ? 'You lose a heart. Rearrange and go again.' : 'That was your last heart.';
  text(ctx, note, W / 2, 374, 17, PAL.ink, 'center');
  const mvp = fightState.sim.units
    .filter(u => u.side === 0 && fightState.dmg.get(u.uid))
    .sort((a, b) => fightState.dmg.get(b.uid) - fightState.dmg.get(a.uid))[0];
  if (mvp) text(ctx, `Star of the show: ${UNIT[mvp.id].name}, ${Math.round(fightState.dmg.get(mvp.uid))} damage`, W / 2, 402, 15, PAL.curtain, 'center', 700);
  button('Continue', 540, 425, 200, 54, continueRun);
  if (won) {
    const pleased = crowdPleased();
    text(ctx, pleased ? `The crowd got its wish: +${CROWD_GOLD} gold` : 'The crowd wanted something else.', W / 2, 505, 14, pleased ? PAL.teal : '#6a5f50', 'center', 700);
  }
}

function drawOver() {
  card(ctx, 360, 170, 560, 440, PAL.paper, 16);
  text(ctx, run.champion ? 'Champion of the Coliseum!' : 'The curtain falls', W / 2, 240, 34, PAL.curtain, 'center', 700);
  text(ctx, `Battles won: ${run.wins}`, W / 2, 310, 20, PAL.ink, 'center');
  text(ctx, `Score: ${score(run)}    Best: ${store.best}`, W / 2, 346, 20, PAL.ink, 'center');
  text(ctx, `Seed ${run.seed}`, W / 2, 382, 15, '#6a5f50', 'center');
  const team = run.owned.filter(p => p.pos).slice(0, 8);
  team.forEach((p, i) => drawUnit(ctx, p.id, W / 2 + (i - (team.length - 1) / 2) * 60, 444, 60, { star: p.star }));
  button(run.champion && encore ? `Play Encore ${encore}` : 'New run', 420, 520, 210, 54, startRun);
  button(shared ? 'Copied!' : 'Copy challenge', 650, 520, 210, 54, share, PAL.paperDim, 18);
}

function drawTitle() {
  card(ctx, 290, 120, 700, 560, PAL.paper, 18);
  text(ctx, 'Pocket Coliseum', W / 2, 205, 62, PAL.curtain, 'center', 700);
  text(ctx, 'A tiny paper theater of war. Draft, arrange, and watch them fight.', W / 2, 270, 19, PAL.ink, 'center');
  ['squire', 'duelist', 'witch', 'dragon', 'queen', 'wolf', 'archer'].forEach((id, i) =>
    drawUnit(ctx, id, 400 + i * 80, 370, 88, { bob: Math.sin(clock * 2 + i) * 3 }));
  const steps = ['Buy: three alike merge into a star', 'Arrange: tough in front, fragile behind', 'Survive ten battles with three hearts'];
  steps.forEach((s, i) => text(ctx, `${i + 1}.  ${s}`, 455, 455 + i * 30, 17));
  button('Raise the curtain', 520, 570, 240, 60, startRun, PAL.gold, 22);
  if (unlocked) {
    button(encore ? `Difficulty: Encore ${encore}` : 'Difficulty: Normal', 520, 531, 240, 30,
      () => { encore = (encore + 1) % (unlocked + 1); }, PAL.paperDim, 14);
  }
  if (store.best) text(ctx, `Best score: ${store.best}`, W / 2, 655, 15, '#6a5f50', 'center');
}

function draw() {
  backdrop();
  hot = [];
  if (screen === 'title') { drawTitle(); return; }
  if (screen === 'over') { drawOver(); return; }
  drawTopBar();
  drawLeftPanel();
  ctx.save();
  if (screen === 'battle' && shake > 0 && !paused) ctx.translate(Math.sin(clock * 90) * shake * 22, Math.cos(clock * 70) * shake * 16);
  drawBoard();
  if (screen === 'prep') {
    drawPrepUnits();
    drawBench();
    drawShop();
    button('Fight!', 960, 420, 276, 70, startBattle, PAL.gold, 28);
  } else drawFight();
  drawEffects();
  if (screen === 'battle') drawCurtain();
  ctx.restore();
  drawInfoPanel();
  drawCrowd();
  button(muted ? 'Sound: off' : 'Sound: on', 1106, 600, 130, 40, doMute, PAL.paperDim, 15);
  if (drag?.moved) {
    const u = run.owned.find(p => p.uid === drag.uid);
    if (u) drawUnit(ctx, u.id, mouse.x, mouse.y - 8, 70, { star: u.star });
  }
  if (toast.t > 0) {
    card(ctx, 490, 20, 300, 40, PAL.gold);
    text(ctx, toast.msg, W / 2, 40, 17, PAL.ink, 'center', 700);
  }
  if (screen === 'prep' && run.relicChoices) drawRelicPick();
  if (screen === 'result') drawResult();
}

// ---------- input ----------

function pointer(e) {
  return { x: (e.clientX - view.ox) / view.scale, y: (e.clientY - view.oy) / view.scale };
}
const under = p => hot.findLast(r => inside(p, r.x, r.y, r.w, r.h));

canvas.addEventListener('pointerdown', e => {
  unlock();
  mouse = pointer(e);
  const r = under(mouse);
  if (e.pointerType === 'touch') hover = r && r.uid == null && !r.onClick ? r.info ?? null : null;
  if (e.button === 2) { if (screen === 'prep' && r?.uid != null) doSell(r.uid); return; }
  if (!r) { selected = null; return; }
  if (screen === 'prep' && r.uid != null) {
    drag = { uid: r.uid, sx: mouse.x, sy: mouse.y, moved: false };
    canvas.setPointerCapture(e.pointerId);
  } else r.onClick?.();
});

canvas.addEventListener('pointermove', e => {
  mouse = pointer(e);
  if (drag && Math.hypot(mouse.x - drag.sx, mouse.y - drag.sy) * view.scale > 8) drag.moved = true;
  hover = drag ? null : under(mouse)?.info ?? null;
  canvas.style.cursor = drag ? 'grabbing' : under(mouse)?.uid != null ? 'grab' : under(mouse)?.onClick ? 'pointer' : 'default';
});

canvas.addEventListener('pointerup', e => {
  mouse = pointer(e);
  const d = drag;
  drag = null;
  if (!d || screen !== 'prep') return;
  if (!d.moved) { selected = d.uid; return; }
  if (inside(mouse, BX, BY, CELL * 8, CELL * 8)) {
    const pos = { col: Math.floor((mouse.x - BX) / CELL), row: Math.floor((mouse.y - BY) / CELL) };
    if (place(run, d.uid, pos)) play('place');
    else { say(deployRows(run).includes(pos.row) ? 'Team is full' : pos.row >= 4 ? 'Use the highlighted rows' : 'Place units on your side'); play('no'); }
  } else if (inside(mouse, BX, BENCH_Y - 8, CELL * 8, CELL + 12)) {
    if (place(run, d.uid, null)) play('place');
    else { say('Bench is full'); play('no'); }
  } else if (inside(mouse, SHOP_X - 8, SHOP_Y - 6, 800, SHOP_H + 12)) doSell(d.uid);
});

canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  unlock();
  const k = e.key.toLowerCase();
  if (k === ' ') e.preventDefault();
  if (k === 'm') doMute();
  else if ((screen === 'title' || screen === 'over') && (k === ' ' || k === 'enter')) startRun();
  else if (screen === 'prep' && run.relicChoices && k >= '1' && k <= '3') { if (takeRelic(run, run.relicChoices[Number(k) - 1])) play('star'); }
  else if (screen === 'prep' && !run.relicChoices) {
    if (k >= '1' && k <= '5') doBuy(Number(k) - 1);
    else if (k === 'r') doReroll();
    else if (k === ' ') startBattle();
    else if (k === 'e') {
      const uid = under(mouse)?.uid ?? selected;
      if (uid != null) doSell(uid);
    }
  } else if (screen === 'battle') {
    if (k === 'f') cycleSpeed();
    else if (k === ' ' || k === 'p') paused = !paused;
  } else if (screen === 'result' && (k === ' ' || k === 'enter')) continueRun();
});

window.addEventListener('resize', resize);

let lastTime = performance.now();
let ready = false;
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  update(dt);
  draw();
  if (view.h > view.w * 1.1) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    text(ctx, 'Turn your device sideways for a bigger stage', view.w / 2, view.h - 40, 15, PAL.paper, 'center', 700);
  }
  if (!ready) { ready = true; window.dispatchEvent(new Event('og:ready')); }
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);
