// Paper-theater drawing helpers. All art is procedural Canvas2D.
import { UNIT } from '../data/content.js';

export const PAL = {
  night: '#2b2233', curtain: '#7a2e35', curtainDark: '#5c2129', wood: '#c89b6a', woodDark: '#b4875a',
  paper: '#f3e9d2', paperDim: '#d9ccb0', ink: '#2b2233', gold: '#e0a83c', teal: '#3f8f8a',
  rust: '#b4503c', green: '#6d9a52', blue: '#52729a',
};

// Fallback for browsers without roundRect (iOS 15 and older): plain corners, same path API.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
}

export const COST_COLOR = ['#8d8577', '#6d9a52', '#52729a', '#8a5c9e', '#d08a2c'];

const BODY = {
  squire: '#9aa7b1', archer: '#7fa65a', apprentice: '#6f7fc2', pup: '#b07a4a', herbalist: '#5e9b78',
  knight: '#aeb8c2', duelist: '#d2705a', witch: '#8a5c9e', boar: '#8f5f45', hunter: '#c29a3f',
  cleric: '#e4d6a4', dancer: '#cc5a7a', sorcerer: '#4b4f86', warden: '#7c6a46', wolf: '#8b93a3',
  marksman: '#d9a93c', dragon: '#c4543e', queen: '#b4508c',
};

export function box(ctx, x, y, w, h, r, fill, stroke, lw = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

// A box with a hard drop shadow, like cut card laid on the table.
export function card(ctx, x, y, w, h, fill = PAL.paper, r = 8) {
  box(ctx, x + 3, y + 4, w, h, r, 'rgba(0,0,0,0.28)');
  box(ctx, x, y, w, h, r, fill);
}

export function text(ctx, str, x, y, size = 16, color = PAL.ink, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function wrap(ctx, str, x, y, width, size, color = PAL.ink, align = 'left') {
  ctx.font = `500 ${size}px Georgia, "Times New Roman", serif`;
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(ctx, l, x, y + i * size * 1.35, size, color, align, 500));
  return lines.length * size * 1.35;
}

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

// A cut-paper shape: filled, with a thin ink edge.
function cut(ctx, pts, fill, lw = 2.5) {
  poly(ctx, pts);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw; ctx.stroke();
}

function dot(ctx, x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill();
}

function line(ctx, pts, color, lw = 3) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.stroke();
}

// One silhouette per role, in a 100x100 space with the feet at (0, 0).
function silhouette(ctx, role) {
  if (role === 'vanguard') poly(ctx, [[-28, 0], [-32, -48], [-16, -66], [16, -66], [32, -48], [28, 0]]);
  else if (role === 'blade') poly(ctx, [[-18, 0], [-30, -34], [0, -74], [30, -34], [18, 0]]);
  else if (role === 'ranger') poly(ctx, [[-16, 0], [-22, -42], [-8, -62], [0, -72], [8, -62], [22, -42], [16, 0]]);
  else if (role === 'mage') poly(ctx, [[-28, 0], [-14, -42], [-24, -46], [4, -82], [16, -46], [12, -42], [28, 0]]);
  else if (role === 'beast') poly(ctx, [[-34, 0], [-36, -34], [-30, -62], [-14, -46], [14, -46], [30, -62], [36, -34], [34, 0]]);
  else { ctx.beginPath(); ctx.moveTo(-26, 0); ctx.quadraticCurveTo(-34, -70, 0, -70); ctx.quadraticCurveTo(34, -70, 26, 0); ctx.closePath(); }
}

// Pieces that sit behind the body: wings, tails, kites, capes.
const BEHIND = {
  dragon(ctx, t) {
    const f = Math.sin(t * 4) * 6;
    for (const m of [-1, 1]) cut(ctx, [[m * 10, -30], [m * 54, -76 + f], [m * 48, -48 + f], [m * 58, -40], [m * 40, -32], [m * 46, -18], [m * 18, -14]], '#e08a4c');
  },
  pup(ctx, t) { const w = Math.sin(t * 9) * 5; cut(ctx, [[-30, -12], [-50, -34 + w], [-44, -38 + w], [-26, -24]], '#8c5c36'); },
  wolf(ctx, t) { const w = Math.sin(t * 3) * 4; cut(ctx, [[-28, -8], [-54, -26 + w], [-46, -48 + w], [-30, -28]], '#c3cad6'); },
  hunter(ctx, t) {
    const w = Math.sin(t * 2) * 4;
    line(ctx, [[-10, -40], [-36, -72 + w]], PAL.paper, 2);
    cut(ctx, [[-36, -94 + w], [-24, -76 + w], [-36, -58 + w], [-48, -76 + w]], '#c4543e');
  },
  queen(ctx) { cut(ctx, [[-38, 2], [-30, -44], [0, -56], [30, -44], [38, 2]], '#7a2e35'); },
  duelist(ctx, t) { const w = Math.sin(t * 6) * 4; cut(ctx, [[-10, -28], [-44, -36 + w], [-38, -26 + w], [-46, -18 + w], [-12, -20]], '#f0c34e'); },
};

// Costume pieces drawn over the body, so every fighter is recognisable on its own.
const COSTUME = {
  squire(ctx) {
    cut(ctx, [[-4, -66], [-14, -86], [4, -80], [12, -88], [8, -66]], '#c4543e');
    line(ctx, [[-27, -46], [27, -46]], '#5f6b75', 5);
  },
  archer(ctx) {
    cut(ctx, [[4, -64], [24, -90], [20, -70], [10, -58]], '#c4543e');
    line(ctx, [[-17, -48], [0, -56], [17, -48]], '#4c6b35', 5);
    line(ctx, [[-17, -16], [17, -16]], '#7b5630', 5);
  },
  apprentice(ctx, t) {
    const f = Math.sin(t * 11) * 2;
    cut(ctx, [[4, -82], [-3, -92], [5 + f, -104], [11, -91]], '#ffcf5a', 1.5);
    line(ctx, [[-14, -48], [13, -48]], PAL.gold, 5);
  },
  pup(ctx) {
    dot(ctx, 3, -20, 13, '#ecd3b0');
    dot(ctx, 3, -25, 5, PAL.ink);
    cut(ctx, [[0, -14], [4, -4], [9, -14]], '#e07a82', 1.5);
  },
  herbalist(ctx) {
    cut(ctx, [[0, -52], [-22, -74], [-3, -72]], '#9ccc65');
    cut(ctx, [[0, -52], [22, -70], [4, -72]], '#7cb342');
    dot(ctx, 0, -14, 6, '#f2a7bc');
    dot(ctx, 0, -14, 2.5, '#ffe27a');
  },
  knight(ctx) {
    box(ctx, -18, -43, 36, 17, 4, '#4a525c');
    cut(ctx, [[-3, -66], [0, -90], [22, -80], [6, -66]], '#52729a');
    dot(ctx, -22, -14, 3, PAL.paper); dot(ctx, 0, -10, 3, PAL.paper);
  },
  duelist(ctx) {
    line(ctx, [[-20, -26], [20, -20]], '#f0c34e', 7);
    line(ctx, [[-12, -58], [14, -52]], PAL.ink, 3);
  },
  witch(ctx, t) {
    cut(ctx, [[-34, -46], [4, -56], [32, -46], [4, -40]], '#4d2f66');
    ctx.globalAlpha = 0.25 + Math.sin(t * 5) * 0.1;
    dot(ctx, -30, -16, 15, '#ffd76a');
    ctx.globalAlpha = 1;
    box(ctx, -36, -23, 12, 15, 3, '#ffd76a', PAL.ink, 2);
  },
  boar(ctx) {
    cut(ctx, [[-16, -46], [-9, -62], [-3, -48], [3, -64], [9, -48], [15, -60], [16, -46]], '#4e6b3a');
    dot(ctx, 2, -19, 11, '#c58f78');
    dot(ctx, -2, -19, 2.5, PAL.ink); dot(ctx, 7, -19, 2.5, PAL.ink);
    cut(ctx, [[-9, -14], [-20, -30], [-3, -19]], '#fff6e0', 1.5);
    cut(ctx, [[13, -14], [24, -30], [7, -19]], '#fff6e0', 1.5);
  },
  hunter(ctx) {
    cut(ctx, [[-24, -52], [0, -68], [26, -52], [0, -56]], '#6b4a2a');
    line(ctx, [[-16, -42], [14, -8]], '#6b4a2a', 5);
  },
  cleric(ctx, t) {
    ctx.beginPath(); ctx.ellipse(0, -80 + Math.sin(t * 2) * 2, 18, 5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = PAL.gold; ctx.lineWidth = 4; ctx.stroke();
    cut(ctx, [[-13, -7], [-8, -22], [0, -25], [8, -22], [13, -7]], PAL.gold);
    dot(ctx, 0, -5, 3.5, PAL.ink);
  },
  dancer(ctx) {
    cut(ctx, [[-30, -4], [-20, -20], [-10, -8], [0, -22], [10, -8], [20, -20], [30, -4], [0, -2]], '#f3a9bd');
    line(ctx, [[-14, -62], [12, -86]], '#e8eef2', 4);
    line(ctx, [[14, -62], [-12, -86]], '#e8eef2', 4);
    dot(ctx, -14, -61, 4, PAL.gold); dot(ctx, 14, -61, 4, PAL.gold);
  },
  sorcerer(ctx, t) {
    dot(ctx, -9, -16, 4, '#cfe3ff'); dot(ctx, 8, -9, 2.5, '#cfe3ff'); dot(ctx, 4, -62, 3, '#cfe3ff');
    for (let i = 0; i < 3; i++) {
      const a = t * 2 + i * 2.1;
      dot(ctx, Math.cos(a) * 34, -38 + Math.sin(a) * 12, 4.5, '#1c1830');
    }
  },
  warden(ctx) {
    for (const [x, y, c] of [[-16, -68, '#6d9a52'], [0, -76, '#86b35f'], [16, -68, '#6d9a52']]) {
      cut(ctx, [[x - 12, y], [x, y - 12], [x + 12, y], [x, y + 8]], c);
    }
    line(ctx, [[-18, -24], [-14, -4]], '#54452a');
    line(ctx, [[-4, -20], [-6, -8]], '#54452a');
    line(ctx, [[-24, -48], [-8, -46]], '#54452a');
  },
  wolf(ctx) {
    cut(ctx, [[-30, -62], [-14, -46], [-30, -34]], '#c3cad6', 1.5);
    cut(ctx, [[30, -62], [14, -46], [30, -34]], '#6e7686', 1.5);
    cut(ctx, [[-12, -26], [16, -26], [3, -6]], '#e6eaf2', 1.5);
    dot(ctx, 3, -9, 3.5, PAL.ink);
  },
  marksman(ctx) {
    cut(ctx, [[-28, -50], [-8, -56], [-4, -76], [10, -74], [12, -56], [30, -50]], '#8a5f10');
    ctx.beginPath(); ctx.arc(10, -34, 8, 0, Math.PI * 2);
    ctx.strokeStyle = PAL.paper; ctx.lineWidth = 2.5; ctx.stroke();
    line(ctx, [[-16, -16], [16, -16]], PAL.paper, 4);
  },
  dragon(ctx) {
    cut(ctx, [[-12, -50], [-24, -74], [-3, -62]], '#f0c34e');
    cut(ctx, [[12, -50], [28, -68], [12, -62]], '#f0c34e');
    for (const y of [-22, -13, -4]) line(ctx, [[-11, y], [0, y + 3], [11, y]], '#f0c34e', 3.5);
  },
  queen(ctx) {
    cut(ctx, [[-18, -50], [-22, -76], [-9, -64], [0, -82], [9, -64], [22, -76], [18, -50]], PAL.gold);
    dot(ctx, 0, -60, 3.5, '#c4543e');
    line(ctx, [[-18, -20], [0, -12], [18, -20]], PAL.paper, 4);
  },
};

// Weapon or prop, so units of one role still read differently from other roles at a glance.
function prop(ctx, role) {
  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.paper;
  ctx.lineWidth = 4;
  ctx.beginPath();
  if (role === 'vanguard') { ctx.roundRect(10, -30, 24, 28, [4, 4, 12, 12]); ctx.fill(); ctx.stroke(); }
  else if (role === 'blade') { ctx.moveTo(18, -14); ctx.lineTo(40, -52); ctx.stroke(); }
  else if (role === 'ranger') { ctx.arc(22, -30, 20, -1.3, 1.3); ctx.closePath(); ctx.stroke(); }
  else if (role === 'mage') { ctx.arc(30, -32, 8, 0, 7); ctx.fill(); ctx.stroke(); }
  else if (role === 'support') { ctx.moveTo(30, -36); ctx.lineTo(30, -14); ctx.moveTo(20, -25); ctx.lineTo(40, -25); ctx.stroke(); }
}

function eyes(ctx, closed) {
  if (closed) {
    line(ctx, [[-10, -34], [-2, -34]], PAL.ink, 2.5);
    line(ctx, [[6, -34], [14, -34]], PAL.ink, 2.5);
    return;
  }
  dot(ctx, -6, -34, 5.5, '#fff6e0'); dot(ctx, 10, -34, 5.5, '#fff6e0');
  dot(ctx, -4.5, -34, 3.2, PAL.ink); dot(ctx, 11.5, -34, 3.2, PAL.ink);
}

export function drawUnit(ctx, id, x, y, size, { side = 0, star = 1, flash = 0, bob = 0, small = false } = {}) {
  const d = UNIT[id];
  const t = performance.now() / 1000;
  const phase = id.charCodeAt(0) * 0.37 + id.length;   // so a team does not blink in unison
  ctx.save();
  ctx.translate(x, y);
  const s = (size / 100) * (small ? 0.7 : 1) * (1 + (star - 1) * 0.1);
  // base disc shows the owner
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(2 * s, 34 * s, 38 * s, 12 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = side === 0 ? PAL.teal : PAL.rust;
  ctx.beginPath(); ctx.ellipse(0, 31 * s, 34 * s, 10 * s, 0, 0, 7); ctx.fill();
  if (star >= 3) {
    ctx.strokeStyle = PAL.gold; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, 31 * s, (40 + Math.sin(t * 5) * 3) * s, 13 * s, 0, 0, 7); ctx.stroke();
  }
  ctx.translate(0, 30 * s + bob);
  ctx.scale(side === 0 ? s : -s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  BEHIND[id]?.(ctx, t + phase);
  silhouette(ctx, d.role);
  ctx.strokeStyle = star >= 3 ? '#ffd76a' : PAL.paper; ctx.lineWidth = 10; ctx.stroke();   // cut-out border
  ctx.fillStyle = flash > 0 ? '#fff6e0' : BODY[id];
  ctx.fill();
  // folded-paper shading: one half of the figure sits in shadow
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(30,15,40,0.16)';
  ctx.fillRect(-60, -100, 60, 105);
  ctx.restore();
  COSTUME[id]?.(ctx, t + phase);
  eyes(ctx, flash > 0 || (t + phase) % 3.7 < 0.12);
  prop(ctx, d.role);
  ctx.restore();
  if (star > 1) text(ctx, '★'.repeat(star), x, y + size * 0.46, size * 0.22, PAL.gold, 'center', 700);
}
