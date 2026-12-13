'use strict';
/* Amber Current — A Day on Willowmere
   A complete original fishing game: cast, wait for the bite, fight the fish
   on a tension line, fill the creel log, upgrade your tackle, and make the
   most of one long day from dawn to dusk. Keyboard + mouse, offline. */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;
const SURFACE = 336;            // waterline y
const DAY_SECONDS = 240;        // one full day of fishing

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = (parseInt(params.get('seed') || '0', 10) >>> 0) || ((Math.random() * 1e9) >>> 0);
function rnd() { // mulberry32
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + rnd() * (b - a);
const ri = (a, b) => Math.floor(rr(a, b + 1));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function mixColor(c1, c2, t) {
  return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
}
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;

/* ---------------- species ----------------
   depth: 0 = just under the surface, 1 = the lake bed.
   fight: how hard it pulls. value: base coins per kilo-ish. */
const SPECIES = [
  { name: 'Reed Minnow',    depth: [0.02, 0.30], kg: [0.05, 0.30], value: 6,   fight: 0.25, stars: 1, body: '#b8d98a', belly: '#eef6d8', fin: '#7fae56', pattern: 'stripe' },
  { name: 'Sun Perch',      depth: [0.05, 0.40], kg: [0.20, 0.90], value: 14,  fight: 0.45, stars: 1, body: '#f5a83c', belly: '#ffe3ae', fin: '#d96f26', pattern: 'bars' },
  { name: 'Pond Sapphire',  depth: [0.15, 0.50], kg: [0.30, 1.10], value: 26,  fight: 0.60, stars: 2, body: '#2e7fd9', belly: '#bfe3ff', fin: '#174f8f', pattern: 'spots' },
  { name: 'Amber Trout',    depth: [0.20, 0.55], kg: [0.50, 2.20], value: 34,  fight: 0.85, stars: 2, body: '#c97b3f', belly: '#f7e3c2', fin: '#8a4d20', pattern: 'spots' },
  { name: 'Glass Carp',     depth: [0.35, 0.70], kg: [0.80, 3.40], value: 30,  fight: 0.80, stars: 2, body: '#9fd8d2', belly: '#eafffb', fin: '#4d9a94', pattern: 'scales' },
  { name: 'Mossback Pike',  depth: [0.30, 0.65], kg: [1.00, 4.50], value: 44,  fight: 1.25, stars: 3, body: '#4d7a3a', belly: '#d8e6b8', fin: '#2e4d22', pattern: 'mottle' },
  { name: 'Copper Eel',     depth: [0.55, 0.90], kg: [0.60, 2.80], value: 58,  fight: 1.10, stars: 3, body: '#b85c33', belly: '#f2c49b', fin: '#7a3517', pattern: 'band', eel: true },
  { name: 'Velvet Catfish', depth: [0.60, 0.95], kg: [1.50, 6.50], value: 52,  fight: 1.45, stars: 3, body: '#5b4a7a', belly: '#cbbde6', fin: '#372b4f', pattern: 'plain', whiskers: true },
  { name: 'Moon Koi',       depth: [0.10, 0.45], kg: [0.70, 3.00], value: 120, fight: 1.15, stars: 4, body: '#f6f1e7', belly: '#ffffff', fin: '#e2543e', pattern: 'koi' },
  { name: 'Old Lanternfish',depth: [0.70, 1.00], kg: [2.00, 8.00], value: 260, fight: 1.90, stars: 5, body: '#ffd94d', belly: '#fff3b0', fin: '#e08a1e', pattern: 'glow', glow: true },
];
const BAITS = [
  { name: 'Worm',        icon: '🪱', cost: 0,   note: 'Honest and free. Shallow fish love it.', depthBonus: 0.0, rare: 0.0 },
  { name: 'Cricket',     icon: '🦗', cost: 40,  note: 'Lively! Mid-water fish come faster.',    depthBonus: 0.15, rare: 0.05 },
  { name: 'Brass Spinner', icon: '✨', cost: 110, note: 'Flash draws predators from the deep.', depthBonus: 0.35, rare: 0.12 },
  { name: 'Glow Lure',   icon: '🔮', cost: 240, note: 'It hums in the dark. Legends notice.',   depthBonus: 0.55, rare: 0.25 },
];
const UPGRADES = [
  { key: 'rod',  name: 'Willow Rod',    icon: '🎣', base: 60,  note: '+cast power, steadier fights' },
  { key: 'line', name: 'Silk Line',     icon: '🧵', base: 55,  note: '+line strength before it snaps' },
  { key: 'reel', name: 'Brass Reel',    icon: '⚙️', base: 70,  note: '+reel speed, fish tire faster' },
];

/* ---------------- state ---------------- */
const S = {
  mode: 'aim',            // aim | charge | cast | wait | bite | fight | caught | shop | tally
  prevMode: 'aim',
  time: 0,                // seconds into the day
  boatX: 330,
  aimAngle: -0.72,        // radians, up-right
  power: 0, powerDir: 1,
  lure: null,             // {x,y,vx,vy} while flying
  bobber: null,           // {x, depth01, sink}
  depthSel: 0.35,         // chosen hook depth 0..1
  bait: 0, baitOwned: [true, false, false, false],
  gear: { rod: 1, line: 1, reel: 1 },
  coins: 25, earned: 0,
  caught: [],             // {sp, kg, coins}
  collection: {},         // species name -> count
  best: null,
  fish: [],
  hooked: null,           // fight state
  biteTimer: 0, biteWindow: 0, nibble: 0,
  interested: null,
  particles: [], ripples: [], floaters: [],
  message: '', messageT: 0,
  paused: false, help: false, muted: false,
  shake: 0, flash: 0,
  lastCatch: null,
  shopSel: 0,
  castCount: 0,
};
const keys = {};
let mouse = { x: 900, y: 200, down: false };

function say(msg, secs) { S.message = msg; S.messageT = secs || 3.2; }
function floater(x, y, text, color, size) {
  S.floaters.push({ x, y, text, color: color || '#fff', size: size || 22, t: 0 });
}
function splash(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    S.particles.push({
      x, y, vx: rr(-90, 90), vy: rr(-230, -40),
      g: 620, t: 0, life: rr(0.35, 0.8), r: rr(1.6, 4.2),
      color: color || 'rgba(235,250,255,0.9)',
    });
  }
  S.ripples.push({ x, y: SURFACE + 4, r: 6, t: 0 });
}

/* ---------------- audio (synthesised, no files) ---------------- */
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, dur, type, vol, slideTo, delay) {
  if (S.muted) return;
  const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol || 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ac.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
const sfx = {
  cast()  { tone(700, 0.35, 'sine', 0.05, 180); },
  splash(){ tone(320, 0.22, 'triangle', 0.10, 90); },
  nibble(){ tone(880, 0.07, 'sine', 0.06); },
  bite()  { tone(1175, 0.16, 'square', 0.07); tone(1568, 0.22, 'square', 0.07, null, 0.09); },
  hook()  { tone(520, 0.14, 'triangle', 0.12, 980); },
  snap()  { tone(1400, 0.18, 'sawtooth', 0.10, 120); },
  coin()  { tone(1319, 0.10, 'square', 0.06); tone(1760, 0.20, 'square', 0.06, null, 0.08); },
  buy()   { tone(784, 0.10, 'triangle', 0.10); tone(1047, 0.14, 'triangle', 0.10, null, 0.09); tone(1319, 0.22, 'triangle', 0.10, null, 0.18); },
  deny()  { tone(196, 0.20, 'square', 0.07, 147); },
  catchFanfare(stars) {
    const base = [523, 659, 784, 1047, 1319, 1568];
    for (let i = 0; i < 3 + stars; i++) tone(base[i], 0.28, 'triangle', 0.11, null, i * 0.11);
  },
  reelClick() { tone(1900 + Math.random() * 500, 0.03, 'square', 0.018); },
};

/* ---------------- fish population ---------------- */
function pickSpecies(depth01) {
  const bait = BAITS[S.bait];
  let total = 0; const weights = [];
  for (const sp of SPECIES) {
    const mid = (sp.depth[0] + sp.depth[1]) / 2;
    const spread = Math.max(0.16, (sp.depth[1] - sp.depth[0]) / 2);
    let w = Math.exp(-Math.pow((depth01 - mid) / spread, 2));
    w *= Math.pow(0.62, sp.stars - 1);                    // rarer = scarcer
    w *= 1 + bait.rare * (sp.stars - 1);                  // fancy bait, fancy fish
    if (sp.name === 'Old Lanternfish') w *= 0.16 + bait.rare; // a legend, not a routine
    weights.push(w); total += w;
  }
  let roll = rnd() * total;
  for (let i = 0; i < SPECIES.length; i++) { roll -= weights[i]; if (roll <= 0) return SPECIES[i]; }
  return SPECIES[0];
}
function makeFish(sp, x, depth01) {
  const kg = rr(sp.kg[0], sp.kg[1]);
  const sizeFrac = (kg - sp.kg[0]) / Math.max(0.01, sp.kg[1] - sp.kg[0]);
  return {
    sp, kg, x: x !== undefined ? x : rr(80, W - 60),
    depth01: depth01 !== undefined ? depth01 : rr(sp.depth[0], sp.depth[1]),
    dir: rnd() < 0.5 ? -1 : 1,
    speed: rr(14, 34) * (sp.eel ? 1.3 : 1),
    len: 34 + sizeFrac * 52 + sp.stars * 5,
    phase: rr(0, Math.PI * 2),
    wander: rr(2, 6),
  };
}
function stockLake() {
  S.fish = [];
  const showcase = [1, 2, 3, 4, 5, 0, 6, 2, 7, 1, 3, 8, 4, 0, 5, 9];
  for (let i = 0; i < showcase.length; i++) {
    const sp = SPECIES[showcase[i]];
    const f = makeFish(sp, 90 + i * 74 + rr(-24, 24));
    if (sp.name === 'Old Lanternfish') { f.x = 1060; f.depth01 = 0.88; }
    if (sp.name === 'Moon Koi') { f.x = 880; f.depth01 = 0.28; }
    S.fish.push(f);
  }
}
const fishY = f => SURFACE + 34 + f.depth01 * (H - SURFACE - 96);

/* ---------------- gameplay ---------------- */
function rodTip() {
  const bend = S.mode === 'fight' && S.hooked ? S.hooked.tension / 100 * 0.55
    : S.mode === 'charge' ? S.power / 100 * 0.30 : 0.06;
  const ang = S.aimAngle + bend * 0.55;
  const handX = S.boatX + 46, handY = SURFACE - 86;
  return { x: handX + Math.cos(ang) * 168, y: handY + Math.sin(ang) * 168, handX, handY, ang, bend };
}
function startCharge() {
  if (S.mode !== 'aim') return;
  S.mode = 'charge'; S.power = 0; S.powerDir = 1;
}
function releaseCast() {
  if (S.mode !== 'charge') return;
  const tip = rodTip();
  const speed = 330 + S.power * (5.4 + S.gear.rod * 0.55);
  S.lure = {
    x: tip.x, y: tip.y,
    vx: Math.cos(S.aimAngle) * speed,
    vy: Math.sin(S.aimAngle) * speed,
  };
  S.mode = 'cast'; S.castCount++;
  sfx.cast();
}
function lureLands() {
  const x = clamp(S.lure.x, 60, W - 40);
  S.bobber = { x, sink: 0 };
  S.lure = null;
  S.mode = 'wait';
  S.biteTimer = rr(2.2, 5.5) / (1 + BAITS[S.bait].rare * 2);
  S.nibble = 0;
  S.interested = null;
  splash(x, SURFACE, 22);
  sfx.splash();
  const dist = Math.round(Math.abs(x - S.boatX) / 14);
  say(dist < 12 ? 'A short cast. The shallows stir…' :
      dist > 42 ? 'A mighty cast — out where the big ones sulk.' :
                  'Nice cast, ' + dist + ' paces out. Now… patience.', 2.6);
}
function hookDepthY() {
  return SURFACE + 30 + clamp(S.depthSel + BAITS[S.bait].depthBonus * 0.4, 0, 1) * (H - SURFACE - 110);
}
function tryHook() {
  if (S.mode === 'bite') {
    const depth01 = clamp((hookDepthY() - SURFACE - 30) / (H - SURFACE - 110), 0, 1);
    const sp = S.interested ? S.interested.sp : pickSpecies(depth01);
    const f = S.interested || makeFish(sp, S.bobber.x, depth01);
    const dist = clamp(Math.abs(S.bobber.x - S.boatX) / 13, 10, 58);
    S.hooked = {
      fish: f, dist, startDist: dist, tension: 34,
      stamina: 55 + f.kg * 26 * sp.fight,
      maxStamina: 55 + f.kg * 26 * sp.fight,
      surgeT: rr(1.6, 3.2), surging: 0, pull: rnd() < 0.5 ? -1 : 1, pullT: rr(1.2, 2.4),
      x: S.bobber.x, y: hookDepthY(), leap: 0, reelAcc: 0,
    };
    S.fish = S.fish.filter(o => o !== f);
    S.mode = 'fight';
    splash(S.bobber.x, SURFACE, 30);
    S.shake = Math.max(S.shake, 3);
    sfx.hook();
    say('HOOKED! ' + (sp.stars >= 4 ? 'Something legendary is on the line!' : 'Hold to reel — ease off when it surges!'), 3);
  } else if (S.mode === 'wait') {
    say('Too eager! Wait for the bite — watch for the !', 2.2);
    S.biteTimer += 1.2;
    splash(S.bobber.x, SURFACE, 8);
  }
}
function endFight(reason) {
  const h = S.hooked;
  if (reason === 'caught') {
    const sp = h.fish.sp;
    const coins = Math.max(2, Math.round(sp.value * (0.45 + h.fish.kg) * rr(0.9, 1.15)));
    const isNew = !S.collection[sp.name];
    S.collection[sp.name] = (S.collection[sp.name] || 0) + 1;
    const entry = { sp, kg: h.fish.kg, coins, isNew };
    S.caught.push(entry);
    S.coins += coins; S.earned += coins;
    if (!S.best || coins > S.best.coins) S.best = entry;
    S.lastCatch = entry;
    S.mode = 'caught';
    S.flash = sp.stars >= 4 ? 0.55 : 0.22;
    sfx.catchFanfare(sp.stars); sfx.coin();
    floater(S.boatX + 90, SURFACE - 150, '+' + coins + ' coins', '#ffd94d', 30);
  } else {
    if (reason === 'snapped') { say('SNAP! The line gave way. A stronger line would hold…', 3.4); sfx.snap(); }
    if (reason === 'escaped') { say('It ran to the end of the line and shook free.', 3.2); sfx.snap(); }
    if (reason === 'spat') { say('It spat the hook at the boat. So close!', 3.2); }
    S.mode = 'aim';
  }
  S.hooked = null; S.bobber = null; S.interested = null;
  S.fish.push(makeFish(pickSpecies(rr(0.1, 0.9))));
}
function updateFight(dt) {
  const h = S.hooked, sp = h.fish.sp;
  const reeling = keys[' '] || mouse.down;
  h.surgeT -= dt; h.pullT -= dt;
  if (h.surgeT <= 0 && h.surging <= 0) {
    h.surging = rr(0.7, 1.25);
    h.surgeT = rr(1.8, 3.4) / Math.max(0.5, sp.fight);
    say('IT SURGES — ease off the reel!', 1.1);
  }
  if (h.surging > 0) h.surging -= dt;
  if (h.pullT <= 0) { h.pull = rnd() < 0.5 ? -1 : 1; h.pullT = rr(1.3, 2.6); }
  const steer = (keys['arrowleft'] || keys['a'] ? -1 : 0) + (keys['arrowright'] || keys['d'] ? 1 : 0);
  const countered = steer !== 0 && steer === -h.pull;

  const strength = sp.fight * (0.55 + h.fish.kg * 0.16) * (h.stamina / h.maxStamina * 0.7 + 0.3);
  if (reeling) {
    const reelRate = (3.1 + S.gear.reel * 0.85) * (countered ? 1.25 : 1);
    h.dist -= reelRate * dt * (h.surging > 0 ? 0.25 : 1);
    h.tension += dt * (26 + strength * 30) * (h.surging > 0 ? 2.15 : 1) * (countered ? 0.55 : 1);
    h.stamina -= dt * (5.5 + S.gear.reel * 1.6);
    h.reelAcc += dt;
    if (h.reelAcc > 0.09) { h.reelAcc = 0; sfx.reelClick(); }
  } else {
    h.tension -= dt * 46;
    h.dist += dt * strength * (h.surging > 0 ? 7.5 : 2.1);
    h.stamina -= dt * 1.1;
  }
  if (steer !== 0 && !countered) h.tension += dt * 13;      // leaning with the fish strains the line
  if (countered) h.tension -= dt * 10;
  h.tension = clamp(h.tension, 0, 118);
  h.stamina = Math.max(0, h.stamina);
  if (h.stamina <= 0) { h.dist -= dt * 6.5; h.tension -= dt * 22; }  // spent fish comes in

  const targetX = S.boatX + 70 + h.dist * 13.5 + h.pull * 26;
  h.x = lerp(h.x, clamp(targetX, 120, W - 50), Math.min(1, dt * 2.4));
  const depthY = SURFACE + 40 + h.fish.depth01 * (H - SURFACE - 130);
  h.y = lerp(h.y, h.dist < 9 ? SURFACE + 16 : depthY, Math.min(1, dt * 1.8));
  if (h.surging > 0 && rnd() < dt * 7) splash(h.x, SURFACE, 7);
  if (h.dist < 7 && rnd() < dt * 2.2) { h.leap = 1; splash(h.x, SURFACE, 18); }
  if (h.leap > 0) h.leap = Math.max(0, h.leap - dt * 1.7);
  S.shake = Math.max(S.shake, h.surging > 0 ? 1.6 : h.tension > 88 ? 2.2 : 0);

  const lineLimit = 96 + S.gear.line * 7;
  if (h.tension >= lineLimit) return endFight('snapped');
  if (h.dist > 64) return endFight('escaped');
  if (h.dist <= 1.6) {
    if (h.stamina > h.maxStamina * 0.55 && rnd() < 0.30) return endFight('spat');
    return endFight('caught');
  }
}
function update(dt) {
  if (S.paused || S.help) return;
  if (!SHOT && S.mode !== 'tally') {
    S.time += dt;
    if (S.time >= DAY_SECONDS) { S.time = DAY_SECONDS; S.mode = 'tally'; say('', 0); }
  }
  if (S.messageT > 0 && !SHOT) S.messageT -= dt;
  S.shake = Math.max(0, S.shake - dt * 9);
  S.flash = Math.max(0, S.flash - dt * 1.4);

  // free-swimming fish
  for (const f of S.fish) {
    f.phase += dt * (2.2 + f.speed * 0.05);
    f.wander -= dt;
    if (f.wander <= 0) { f.wander = rr(2.5, 6); if (rnd() < 0.4) f.dir *= -1; }
    let vx = f.dir * f.speed;
    if ((S.mode === 'wait' || S.mode === 'bite') && S.interested === f && S.bobber) {
      const tx = S.bobber.x, ty = hookDepthY();
      const dx = tx - f.x;
      vx = clamp(dx * 1.4, -95, 95);
      f.dir = dx >= 0 ? 1 : -1;
      f.depth01 = lerp(f.depth01, clamp((ty - SURFACE - 34) / (H - SURFACE - 96), 0.02, 0.98), Math.min(1, dt * 1.6));
    }
    f.x += vx * dt;
    if (f.x < 46) { f.x = 46; f.dir = 1; }
    if (f.x > W - 46) { f.x = W - 46; f.dir = -1; }
  }
  // particles / ripples / floaters
  for (const p of S.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; }
  S.particles = S.particles.filter(p => p.t < p.life);
  for (const r of S.ripples) { r.t += dt; r.r += dt * 46; }
  S.ripples = S.ripples.filter(r => r.t < 1.15);
  for (const f of S.floaters) { if (!SHOT) { f.t += dt; f.y -= dt * 34; } }
  S.floaters = S.floaters.filter(f => f.t < 1.9);
  if (SHOT) return; // screenshot scenes hold their pose; only the lake ambience moves

  if (S.mode === 'aim') {
    if (keys['a'] || keys['arrowleft']) S.boatX -= 150 * dt;
    if (keys['d'] || keys['arrowright']) S.boatX += 150 * dt;
    S.boatX = clamp(S.boatX, 170, 560);
    if (keys['w'] || keys['arrowup']) S.aimAngle -= 0.85 * dt;
    if (keys['s'] || keys['arrowdown']) S.aimAngle += 0.85 * dt;
    S.aimAngle = clamp(S.aimAngle, -1.25, -0.18);
  }
  if (S.mode === 'charge') {
    S.power += S.powerDir * dt * 118;
    if (S.power >= 100) { S.power = 100; S.powerDir = -1; }
    if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
  }
  if (S.mode === 'cast' && S.lure) {
    S.lure.vy += 760 * dt;
    S.lure.x += S.lure.vx * dt;
    S.lure.y += S.lure.vy * dt;
    if (S.lure.y >= SURFACE && S.lure.vy > 0) lureLands();
    if (S.lure && S.lure.x > W + 40) { S.lure = null; S.mode = 'aim'; say('That one sailed clean over the lake!', 2.4); }
  }
  if (S.mode === 'wait') {
    S.bobber.sink = Math.min(1, S.bobber.sink + dt * 0.8);
    if (!S.interested) {
      const depth01 = clamp((hookDepthY() - SURFACE - 30) / (H - SURFACE - 110), 0, 1);
      let best = null, bestScore = 1e9;
      for (const f of S.fish) {
        const score = Math.abs(f.x - S.bobber.x) + Math.abs(f.depth01 - depth01) * 520 - f.sp.stars * 14;
        if (score < bestScore) { bestScore = score; best = f; }
      }
      S.interested = best;
    }
    S.biteTimer -= dt;
    if (S.biteTimer < 1.15 && S.nibble === 0) { S.nibble = 1; sfx.nibble(); splash(S.bobber.x, SURFACE, 5); }
    if (S.biteTimer < 0.55 && S.nibble === 1) { S.nibble = 2; sfx.nibble(); splash(S.bobber.x, SURFACE, 7); }
    if (S.biteTimer <= 0) {
      S.mode = 'bite'; S.biteWindow = 0.95;
      splash(S.bobber.x, SURFACE, 20);
      sfx.bite();
    }
  }
  if (S.mode === 'bite') {
    S.biteWindow -= dt;
    if (S.biteWindow <= 0) {
      say('It slipped away… strike the instant you see the !', 2.8);
      S.mode = 'wait'; S.biteTimer = rr(2.4, 5); S.nibble = 0; S.interested = null;
    }
  }
  if (S.mode === 'fight' && S.hooked) updateFight(dt);
}

/* ---------------- drawing ---------------- */
function skyPalette() {
  const t = clamp(S.time / DAY_SECONDS, 0, 1);
  // dawn -> morning -> afternoon -> golden dusk
  const stops = [
    { t: 0.00, top: [58, 74, 128],  mid: [240, 150, 110], low: [255, 205, 140], water: [38, 96, 120], deep: [16, 52, 78] },
    { t: 0.28, top: [74, 150, 205], mid: [150, 205, 232], low: [215, 240, 244], water: [42, 128, 150], deep: [18, 72, 96] },
    { t: 0.62, top: [70, 140, 200], mid: [160, 210, 230], low: [235, 242, 220], water: [40, 124, 142], deep: [16, 68, 92] },
    { t: 0.86, top: [84, 82, 150],  mid: [244, 150, 96],  low: [255, 196, 110], water: [44, 100, 122], deep: [18, 54, 82] },
    { t: 1.00, top: [36, 42, 92],   mid: [150, 88, 110],  low: [240, 140, 96],  water: [30, 76, 104],  deep: [12, 40, 66] },
  ];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i].t && t <= stops[i + 1].t) { a = stops[i]; b = stops[i + 1]; break; }
  }
  const f = clamp((t - a.t) / Math.max(0.001, b.t - a.t), 0, 1);
  const out = {};
  for (const k of ['top', 'mid', 'low', 'water', 'deep']) out[k] = mixColor(a[k], b[k], f);
  out.t = t;
  return out;
}
const CLOUDS = [];
for (let i = 0; i < 9; i++) CLOUDS.push({ x: (i * 173 + 60) % (W + 240) - 120, y: 34 + (i * 37) % 120, s: 0.7 + (i % 4) * 0.28, v: 2.5 + (i % 3) });
const PINES = [];
for (let i = 0; i < 46; i++) PINES.push({ x: i * 29 + (i % 5) * 4, h: 30 + ((i * 53) % 44), tone: i % 3 });

function drawSky(pal, now) {
  const g = ctx.createLinearGradient(0, 0, 0, SURFACE + 10);
  g.addColorStop(0, css(pal.top)); g.addColorStop(0.55, css(pal.mid)); g.addColorStop(1, css(pal.low));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, SURFACE + 10);
  // sun on its arc
  const t = pal.t;
  const sunX = lerp(150, W - 150, t);
  const sunY = SURFACE - 36 - Math.sin(t * Math.PI) * 218;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, 'rgba(255,236,170,0.95)');
  glow.addColorStop(0.25, 'rgba(255,205,110,0.45)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow; ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(sunX, sunY, 27, 0, Math.PI * 2); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  for (const c of CLOUDS) {
    const x = ((c.x + now * c.v) % (W + 300)) - 150;
    ctx.beginPath();
    ctx.ellipse(x, c.y, 58 * c.s, 17 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 36 * c.s, c.y + 6, 38 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 40 * c.s, c.y + 5, 42 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // birds
  ctx.strokeStyle = 'rgba(30,45,60,0.75)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const bx = ((i * 263 + now * 17) % (W + 160)) - 80;
    const by = 66 + (i * 29) % 78 + Math.sin(now * 2 + i) * 4;
    const flap = Math.sin(now * 7 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap); ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap);
    ctx.stroke();
  }
  // far mountains with snow
  ctx.fillStyle = 'rgba(96,118,158,0.85)';
  ctx.beginPath(); ctx.moveTo(0, SURFACE);
  const peaks = [[0, 250], [150, 150], [300, 238], [470, 128], [640, 232], [800, 142], [960, 240], [1120, 158], [1280, 252]];
  for (const p of peaks) ctx.lineTo(p[0], p[1]);
  ctx.lineTo(W, SURFACE); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const p of [[150, 150], [470, 128], [800, 142], [1120, 158]]) {
    ctx.beginPath();
    ctx.moveTo(p[0] - 30, p[1] + 34); ctx.lineTo(p[0], p[1]); ctx.lineTo(p[0] + 30, p[1] + 34);
    ctx.lineTo(p[0] + 12, p[1] + 24); ctx.lineTo(p[0], p[1] + 36); ctx.lineTo(p[0] - 13, p[1] + 23);
    ctx.closePath(); ctx.fill();
  }
  // nearer green hills
  ctx.fillStyle = '#3f7a52';
  ctx.beginPath(); ctx.moveTo(0, SURFACE);
  ctx.quadraticCurveTo(180, 238, 420, 300);
  ctx.quadraticCurveTo(700, 356, 940, 296);
  ctx.quadraticCurveTo(1140, 250, W, 304);
  ctx.lineTo(W, SURFACE); ctx.closePath(); ctx.fill();
  // pine shore
  for (const p of PINES) {
    const baseY = SURFACE - 2 - Math.abs(Math.sin(p.x * 0.011)) * 16;
    ctx.fillStyle = ['#24513a', '#2c5f42', '#1d4632'][p.tone];
    ctx.beginPath();
    ctx.moveTo(p.x, baseY - p.h);
    ctx.lineTo(p.x - p.h * 0.30, baseY);
    ctx.lineTo(p.x + p.h * 0.30, baseY);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(p.x - 2, baseY - 4, 4, 7);
  }
}
function drawWater(pal, now) {
  const g = ctx.createLinearGradient(0, SURFACE, 0, H);
  g.addColorStop(0, css(pal.water)); g.addColorStop(1, css(pal.deep));
  ctx.fillStyle = g; ctx.fillRect(0, SURFACE, W, H - SURFACE);
  // sun glitter path
  const sunX = lerp(150, W - 150, pal.t);
  ctx.fillStyle = 'rgba(255,220,140,0.20)';
  for (let i = 0; i < 26; i++) {
    const y = SURFACE + 8 + i * 5.5;
    const wdt = 26 + i * 6 + Math.sin(now * 3 + i * 1.9) * 16;
    ctx.fillRect(sunX - wdt / 2 + Math.sin(now * 2 + i) * 9, y, wdt, 2.6);
  }
  // light rays
  ctx.fillStyle = 'rgba(190,240,255,0.07)';
  for (let i = 0; i < 6; i++) {
    const x = 120 + i * 205 + Math.sin(now * 0.4 + i) * 14;
    ctx.beginPath();
    ctx.moveTo(x, SURFACE); ctx.lineTo(x + 54, SURFACE);
    ctx.lineTo(x + 150, H); ctx.lineTo(x + 40, H);
    ctx.closePath(); ctx.fill();
  }
  // depth zone labels
  ctx.font = '700 13px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fillText('· SHALLOWS ·', 18, SURFACE + 58);
  ctx.fillText('· MIDWATER ·', 18, SURFACE + 196);
  ctx.fillText('· THE DEEP ·', 18, SURFACE + 322);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1; ctx.setLineDash([5, 9]);
  for (const y of [SURFACE + 128, SURFACE + 256]) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.setLineDash([]);
  // lake bed: rocks, weeds, a sunken log and old treasure
  ctx.fillStyle = 'rgba(24,44,52,0.55)';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, H - 22 - Math.abs(Math.sin(x * 0.017)) * 20);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 22; i++) {
    const x = 30 + i * 59 + (i % 4) * 9;
    const sway = Math.sin(now * 1.6 + i * 1.3) * 7;
    ctx.strokeStyle = i % 3 ? 'rgba(64,160,110,0.75)' : 'rgba(46,130,96,0.8)';
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, H - 18);
    ctx.quadraticCurveTo(x + sway, H - 66, x + sway * 1.8, H - 104 - (i % 5) * 13);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(70,52,34,0.9)';
  ctx.save(); ctx.translate(1015, H - 44); ctx.rotate(-0.06);
  ctx.fillRect(-86, -13, 172, 26);
  ctx.fillStyle = 'rgba(120,90,55,0.9)';
  ctx.beginPath(); ctx.ellipse(-86, 0, 12, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // bubbles
  ctx.strokeStyle = 'rgba(220,248,255,0.5)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    const bx = (i * 149 + 70) % W;
    const by = H - 30 - ((now * (14 + i % 5 * 4) + i * 67) % (H - SURFACE - 60));
    ctx.beginPath(); ctx.arc(bx + Math.sin(now * 3 + i) * 4, by, 2 + (i % 3), 0, Math.PI * 2); ctx.stroke();
  }
  // surface sparkle line
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 16) {
    const y = SURFACE + Math.sin(x * 0.045 + now * 2.6) * 2.2;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // lily pads
  for (const lx of [96, 150, 1150, 1212]) {
    ctx.fillStyle = '#3e9a5c';
    ctx.beginPath(); ctx.ellipse(lx, SURFACE + 7, 30, 8, 0, 0.25, Math.PI * 2 - 0.25); ctx.fill();
    ctx.fillStyle = '#ffb7d5';
    ctx.beginPath(); ctx.arc(lx + 9, SURFACE + 2, 6, 0, Math.PI * 2); ctx.fill();
  }
}
function drawFishShape(sp, len, dir, phase, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  ctx.scale(dir, 1);
  const hgt = len * (sp.eel ? 0.20 : 0.42);
  const wag = Math.sin(phase) * len * 0.10;
  if (sp.glow) {
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, len * 0.95);
    g.addColorStop(0, 'rgba(255,220,90,0.55)'); g.addColorStop(1, 'rgba(255,220,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, len * 0.95, 0, Math.PI * 2); ctx.fill();
  }
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.38, 0);
  ctx.lineTo(-len * 0.62, -hgt * 0.78 + wag);
  ctx.quadraticCurveTo(-len * 0.50, wag * 0.4, -len * 0.62, hgt * 0.78 + wag);
  ctx.closePath(); ctx.fill();
  // dorsal fin
  ctx.beginPath();
  ctx.moveTo(-len * 0.16, -hgt * 0.42);
  ctx.quadraticCurveTo(len * 0.02, -hgt * 0.95, len * 0.20, -hgt * 0.40);
  ctx.closePath(); ctx.fill();
  // body
  const bg = ctx.createLinearGradient(0, -hgt / 2, 0, hgt / 2);
  bg.addColorStop(0, sp.body); bg.addColorStop(0.62, sp.body); bg.addColorStop(1, sp.belly);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-len * 0.44, 0);
  ctx.quadraticCurveTo(-len * 0.10, -hgt * 0.62, len * 0.30, -hgt * 0.34);
  ctx.quadraticCurveTo(len * 0.52, -hgt * 0.10, len * 0.52, 0);
  ctx.quadraticCurveTo(len * 0.52, hgt * 0.10, len * 0.30, hgt * 0.34);
  ctx.quadraticCurveTo(-len * 0.10, hgt * 0.62, -len * 0.44, 0);
  ctx.closePath(); ctx.fill();
  ctx.save(); ctx.clip();
  // pattern
  if (sp.pattern === 'bars' || sp.pattern === 'band') {
    ctx.fillStyle = 'rgba(60,32,10,0.38)';
    for (let i = 0; i < 4; i++) ctx.fillRect(-len * 0.28 + i * len * 0.17, -hgt * 0.6, len * 0.07, hgt * 1.2);
  } else if (sp.pattern === 'stripe') {
    ctx.fillStyle = 'rgba(70,120,50,0.55)';
    ctx.fillRect(-len * 0.44, -hgt * 0.10, len * 0.96, hgt * 0.20);
  } else if (sp.pattern === 'spots' || sp.pattern === 'mottle') {
    ctx.fillStyle = sp.pattern === 'spots' ? 'rgba(70,36,16,0.5)' : 'rgba(24,48,20,0.45)';
    for (let i = 0; i < 9; i++) {
      const sx = -len * 0.34 + (i % 5) * len * 0.17;
      const sy = -hgt * 0.30 + Math.floor(i / 5) * hgt * 0.42 + (i % 2) * 4;
      ctx.beginPath(); ctx.arc(sx, sy, len * 0.045, 0, Math.PI * 2); ctx.fill();
    }
  } else if (sp.pattern === 'koi') {
    ctx.fillStyle = '#e2543e';
    ctx.beginPath(); ctx.ellipse(-len * 0.12, -hgt * 0.16, len * 0.20, hgt * 0.34, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(len * 0.30, hgt * 0.14, len * 0.13, hgt * 0.26, -0.3, 0, Math.PI * 2); ctx.fill();
  } else if (sp.pattern === 'scales') {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.arc(-len * 0.3 + i * len * 0.16, 0, hgt * 0.34, -1.1, 1.1); ctx.stroke();
    }
  } else if (sp.pattern === 'glow') {
    ctx.fillStyle = '#fff7cf';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.arc(-len * 0.30 + i * len * 0.16, Math.sin(i * 2.1) * hgt * 0.18, len * 0.05, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // side fin
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(len * 0.08, hgt * 0.10);
  ctx.quadraticCurveTo(-len * 0.06, hgt * 0.55 + wag * 0.4, len * 0.20, hgt * 0.34);
  ctx.closePath(); ctx.fill();
  // gill + eye + mouth
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(len * 0.24, 0, hgt * 0.34, -1.15, 1.15); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(len * 0.36, -hgt * 0.14, Math.max(3, len * 0.055), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#14202a';
  ctx.beginPath(); ctx.arc(len * 0.38, -hgt * 0.14, Math.max(1.8, len * 0.030), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(len * 0.50, hgt * 0.08, len * 0.045, 0.4, 2.2); ctx.stroke();
  if (sp.whiskers) {
    ctx.strokeStyle = 'rgba(240,235,255,0.85)'; ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(len * 0.50, hgt * 0.10);
      ctx.quadraticCurveTo(len * 0.66, hgt * (0.10 + 0.22 * s), len * 0.78, hgt * (0.05 + 0.34 * s));
      ctx.stroke();
    }
  }
  if (sp.glow) { // the lantern lure
    ctx.strokeStyle = '#8a5a10'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(len * 0.34, -hgt * 0.34);
    ctx.quadraticCurveTo(len * 0.52, -hgt * 0.95, len * 0.68, -hgt * 0.78); ctx.stroke();
    const lg = ctx.createRadialGradient(len * 0.70, -hgt * 0.76, 1, len * 0.70, -hgt * 0.76, len * 0.30);
    lg.addColorStop(0, 'rgba(255,246,190,1)'); lg.addColorStop(1, 'rgba(255,210,80,0)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(len * 0.70, -hgt * 0.76, len * 0.30, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawBoatAndAngler(now) {
  const bob = Math.sin(now * 1.7) * 3;
  const bx = S.boatX, by = SURFACE + bob;
  // reflection shadow
  ctx.fillStyle = 'rgba(10,40,55,0.30)';
  ctx.beginPath(); ctx.ellipse(bx, SURFACE + 26, 128, 15, 0, 0, Math.PI * 2); ctx.fill();
  // hull
  ctx.fillStyle = '#8a5a30';
  ctx.beginPath();
  ctx.moveTo(bx - 118, by - 16);
  ctx.lineTo(bx + 122, by - 16);
  ctx.quadraticCurveTo(bx + 96, by + 30, bx + 52, by + 38);
  ctx.lineTo(bx - 58, by + 38);
  ctx.quadraticCurveTo(bx - 102, by + 28, bx - 118, by - 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a9713d';
  ctx.fillRect(bx - 118, by - 22, 240, 12);
  ctx.strokeStyle = 'rgba(70,42,18,0.55)'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(bx - 104 + i * 8, by - 2 + i * 13);
    ctx.lineTo(bx + 106 - i * 10, by - 2 + i * 13); ctx.stroke();
  }
  ctx.fillStyle = '#c94f38'; // painted stripe
  ctx.fillRect(bx - 112, by - 9, 226, 6);
  // bench, creel bucket with tails, lantern
  ctx.fillStyle = '#6e4525'; ctx.fillRect(bx - 34, by - 34, 78, 10);
  ctx.fillStyle = '#546e7a';
  ctx.beginPath(); ctx.moveTo(bx - 96, by - 46); ctx.lineTo(bx - 58, by - 46);
  ctx.lineTo(bx - 63, by - 16); ctx.lineTo(bx - 91, by - 16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d7e6ea'; ctx.fillRect(bx - 97, by - 50, 40, 6);
  const tails = Math.min(3, S.caught.length);
  for (let i = 0; i < tails; i++) {
    ctx.save(); ctx.translate(bx - 88 + i * 13, by - 52); ctx.rotate(-0.5 + i * 0.42);
    ctx.fillStyle = ['#f5a83c', '#2e7fd9', '#9fd8d2'][i];
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-9, -17); ctx.lineTo(9, -17); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  const lampGlow = 0.35 + clamp(S.time / DAY_SECONDS, 0, 1) * 0.65;
  const lg = ctx.createRadialGradient(bx + 104, by - 44, 2, bx + 104, by - 44, 52);
  lg.addColorStop(0, `rgba(255,214,120,${0.75 * lampGlow})`); lg.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(bx + 104, by - 44, 52, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(bx + 104, by - 14); ctx.lineTo(bx + 104, by - 34); ctx.stroke();
  ctx.fillStyle = '#ffd94d'; ctx.fillRect(bx + 97, by - 52, 14, 18);
  ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 2; ctx.strokeRect(bx + 97, by - 52, 14, 18);

  // angler
  const ax = bx + 8, ay = by - 24;             // seat point
  const lean = S.mode === 'fight' ? 0.14 : S.mode === 'charge' ? -0.10 : 0.03;
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(lean);
  ctx.strokeStyle = '#33475b'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(26, 2); ctx.lineTo(30, 20); ctx.stroke();   // legs
  ctx.beginPath(); ctx.moveTo(-4, -6); ctx.lineTo(-24, 4); ctx.lineTo(-20, 20); ctx.stroke();
  ctx.fillStyle = '#2e7d6b';                   // jacket
  ctx.beginPath();
  ctx.moveTo(-17, 2); ctx.quadraticCurveTo(-20, -42, -6, -56);
  ctx.lineTo(16, -56); ctx.quadraticCurveTo(24, -30, 18, 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c49b';                   // head
  ctx.beginPath(); ctx.arc(6, -70, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a3d22';                   // beard
  ctx.beginPath(); ctx.arc(12, -60, 9, 0.2, Math.PI * 0.95); ctx.fill();
  ctx.fillStyle = '#e8b13c';                   // sou'wester hat
  ctx.beginPath(); ctx.ellipse(5, -80, 26, 7, -0.08, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(4, -82, 15, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#14202a';
  ctx.beginPath(); ctx.arc(14, -71, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // arms to the rod grip
  const tip = rodTip();
  ctx.strokeStyle = '#2e7d6b'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax + 12, ay - 46);
  ctx.quadraticCurveTo(ax + 34, ay - 52, tip.handX - 6, tip.handY + 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ax + 8, ay - 38);
  ctx.quadraticCurveTo(ax + 30, ay - 34, tip.handX - 16, tip.handY + 14); ctx.stroke();
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(tip.handX - 6, tip.handY + 6, 6.5, 0, Math.PI * 2); ctx.fill();

  // rod, bent under load
  const bend = tip.bend;
  const midX = tip.handX + Math.cos(S.aimAngle) * 92;
  const midY = tip.handY + Math.sin(S.aimAngle) * 92 + bend * 26;
  ctx.strokeStyle = '#6e4525'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(tip.handX - 22, tip.handY + 18);
  ctx.quadraticCurveTo(midX, midY, tip.x, tip.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,200,0.8)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(tip.handX - 22, tip.handY + 16);
  ctx.quadraticCurveTo(midX, midY - 2, tip.x, tip.y); ctx.stroke();
  // reel
  ctx.fillStyle = '#c9a227';
  ctx.beginPath(); ctx.arc(tip.handX - 2, tip.handY + 16, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a5c10'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(tip.handX - 2, tip.handY + 16, 9, 0, Math.PI * 2); ctx.stroke();
  return tip;
}
function drawLine(tip, now) {
  ctx.strokeStyle = 'rgba(250,252,255,0.92)'; ctx.lineWidth = 1.8;
  let end = null;
  if (S.mode === 'cast' && S.lure) end = S.lure;
  else if ((S.mode === 'wait' || S.mode === 'bite') && S.bobber) end = { x: S.bobber.x, y: SURFACE + 2 };
  else if (S.mode === 'fight' && S.hooked) {
    const h = S.hooked;
    end = { x: h.x + h.fish.len * 0.42, y: h.y - h.leap * 74 };
  }
  if (end) {
    const sag = S.mode === 'fight' ? 6 : 42;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + end.x) / 2, Math.max(tip.y, end.y) + sag, end.x, end.y);
    ctx.stroke();
  }
  if (S.mode === 'aim' || S.mode === 'charge') {
    // dotted cast preview
    const power = S.mode === 'charge' ? S.power : 46;
    const speed = 330 + power * (5.4 + S.gear.rod * 0.55);
    let px = tip.x, py = tip.y;
    let vx = Math.cos(S.aimAngle) * speed, vy = Math.sin(S.aimAngle) * speed;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 42; i++) {
      vy += 760 * 0.045; px += vx * 0.045; py += vy * 0.045;
      if (py > SURFACE) break;
      if (i % 2 === 0) { ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.strokeStyle = 'rgba(255,217,77,0.9)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(clamp(px, 60, W - 40), SURFACE + 5, 22, 6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if ((S.mode === 'wait' || S.mode === 'bite') && S.bobber) {
    const bx = S.bobber.x;
    const dip = S.mode === 'bite' ? 9 : S.nibble ? Math.sin(now * 16) * 3.5 : Math.sin(now * 2.4) * 2;
    // line down to the hook + bait
    ctx.strokeStyle = 'rgba(250,252,255,0.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(bx, SURFACE + dip);
    ctx.quadraticCurveTo(bx + 7, (SURFACE + hookDepthY()) / 2, bx, hookDepthY()); ctx.stroke();
    ctx.font = '17px serif'; ctx.textAlign = 'center';
    ctx.fillText(BAITS[S.bait].icon, bx, hookDepthY() + 6);
    // bobber
    ctx.fillStyle = '#e2543e';
    ctx.beginPath(); ctx.arc(bx, SURFACE - 3 + dip, 9, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(bx, SURFACE - 3 + dip, 9, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(20,32,42,0.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(bx, SURFACE - 3 + dip, 9, 0, Math.PI * 2); ctx.stroke();
    if (S.mode === 'bite') {
      const pulse = 1 + Math.sin(now * 14) * 0.16;
      ctx.save(); ctx.translate(bx, SURFACE - 58); ctx.scale(pulse, pulse);
      ctx.fillStyle = '#e2543e';
      ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.4; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '900 34px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillText('!', 0, 12);
      ctx.restore();
    }
  }
  if (S.mode === 'cast' && S.lure) {
    ctx.font = '17px serif'; ctx.textAlign = 'center';
    ctx.fillText(BAITS[S.bait].icon, S.lure.x, S.lure.y + 6);
  }
}
function panel(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function clockText() {
  const mins = 6 * 60 + (S.time / DAY_SECONDS) * 14 * 60;
  const hh = Math.floor(mins / 60), mm = Math.floor(mins % 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}
function drawHUD(now) {
  // top bar
  ctx.fillStyle = 'rgba(13,34,46,0.72)';
  panel(14, 12, W - 28, 58, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,77,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d'; ctx.font = '900 25px Georgia, serif';
  ctx.fillText('🎣 Amber Current', 30, 50);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = 'italic 14px Georgia, serif';
  ctx.fillText('a day on Willowmere', 252, 50);
  // clock + day progress
  ctx.fillStyle = '#fff'; ctx.font = '900 24px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(clockText(), 560, 42);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  panel(470, 52, 180, 8, 4); ctx.fill();
  ctx.fillStyle = '#ffb347';
  const dp = clamp(S.time / DAY_SECONDS, 0, 1);
  if (dp > 0.01) { panel(470, 52, Math.max(10, 180 * dp), 8, 4); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '11px Georgia, serif'; ctx.textAlign = 'right';
  ctx.fillText('06:00', 464, 60);
  ctx.textAlign = 'left'; ctx.fillText('20:00', 656, 60);
  // coins / caught / species
  ctx.font = '900 23px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d'; ctx.fillText('🪙 ' + S.coins, 704, 50);
  ctx.fillStyle = '#bfe3ff'; ctx.fillText('🧺 ' + S.caught.length + ' caught', 812, 50);
  const speciesCount = Object.keys(S.collection).length;
  ctx.fillStyle = '#a8e6b0'; ctx.fillText('📖 ' + speciesCount + '/10 species', 986, 50);
  // collection strip
  for (let i = 0; i < SPECIES.length; i++) {
    const sp = SPECIES[i];
    const x = W - 44 - (SPECIES.length - 1 - i) * 0; // placeholder, strip drawn below-right instead
    void x; void sp;
  }
  // bottom tackle bar
  ctx.fillStyle = 'rgba(13,34,46,0.72)';
  panel(14, H - 66, 640, 54, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1.4; ctx.stroke();
  for (let i = 0; i < BAITS.length; i++) {
    const x = 28 + i * 118;
    const owned = S.baitOwned[i];
    if (S.bait === i) {
      ctx.fillStyle = 'rgba(255,217,77,0.28)';
      panel(x - 6, H - 60, 110, 42, 10); ctx.fill();
      ctx.strokeStyle = '#ffd94d'; ctx.stroke();
    }
    ctx.font = '21px serif'; ctx.textAlign = 'left';
    ctx.globalAlpha = owned ? 1 : 0.38;
    ctx.fillText(BAITS[i].icon, x, H - 32);
    ctx.fillStyle = '#fff'; ctx.font = '700 14px Georgia, serif';
    ctx.fillText((i + 1) + ' ' + BAITS[i].name.split(' ')[0], x + 30, H - 38);
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = '11.5px Georgia, serif';
    ctx.fillText(owned ? (S.bait === i ? 'on the hook' : 'ready') : '🪙 ' + BAITS[i].cost + ' in shop', x + 30, H - 23);
    ctx.globalAlpha = 1;
  }
  // depth gauge
  const dx = 540;
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '700 12px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText('HOOK DEPTH  Z/X', dx, H - 46);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  panel(dx, H - 38, 96, 9, 4); ctx.fill();
  ctx.fillStyle = '#57c7e3';
  panel(dx, H - 38, Math.max(9, 96 * clamp(S.depthSel, 0, 1)), 9, 4); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '12px Georgia, serif';
  ctx.fillText(S.depthSel < 0.34 ? 'shallows' : S.depthSel < 0.7 ? 'midwater' : 'the deep', dx, H - 16);
  // shop / help buttons hint
  ctx.fillStyle = 'rgba(13,34,46,0.72)';
  panel(W - 252, H - 66, 238, 54, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.stroke();
  ctx.fillStyle = '#ffd94d'; ctx.font = '900 17px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('🛒 B — Tackle Shop', W - 133, H - 40);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '13px Georgia, serif';
  ctx.fillText('H help · P pause · M ' + (S.muted ? 'unmute' : 'mute'), W - 133, H - 20);

  // context prompt
  let prompt = '';
  if (S.mode === 'aim') prompt = 'Move mouse to aim · HOLD Space / mouse to charge the cast · A/D row the boat';
  if (S.mode === 'charge') prompt = 'Release to cast!  Power ' + Math.round(S.power) + '%';
  if (S.mode === 'wait') prompt = 'Watch the bobber… strike with Space / click the instant you see  !';
  if (S.mode === 'bite') prompt = 'STRIKE!  Space / click — NOW!';
  if (S.mode === 'fight' && S.hooked) {
    prompt = S.hooked.surging > 0 ? '⚠ IT SURGES — let go of the reel!'
      : 'HOLD Space / mouse to reel · lean ' + (S.hooked.pull > 0 ? '◀ LEFT (A)' : 'RIGHT (D) ▶') + ' against its pull';
  }
  if (prompt) {
    ctx.font = '900 20px Georgia, serif';
    const wdt = ctx.measureText(prompt).width + 44;
    ctx.fillStyle = S.mode === 'bite' ? 'rgba(180,40,28,0.88)' : 'rgba(13,34,46,0.78)';
    panel(W / 2 - wdt / 2, H - 118, wdt, 40, 20); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,77,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.fillText(prompt, W / 2, H - 92);
  }
  if (S.mode === 'charge') {
    ctx.fillStyle = 'rgba(13,34,46,0.8)';
    panel(W / 2 - 170, 92, 340, 34, 17); ctx.fill();
    const grad = ctx.createLinearGradient(W / 2 - 158, 0, W / 2 + 158, 0);
    grad.addColorStop(0, '#57c785'); grad.addColorStop(0.65, '#ffd94d'); grad.addColorStop(1, '#e2543e');
    ctx.fillStyle = grad;
    panel(W / 2 - 158, 101, Math.max(12, 316 * S.power / 100), 16, 8); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '900 15px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('CAST POWER', W / 2, 90);
  }
  if (S.messageT > 0 && S.message) {
    ctx.font = 'italic 700 21px Georgia, serif';
    const wdt = ctx.measureText(S.message).width + 48;
    ctx.globalAlpha = clamp(S.messageT, 0, 1);
    ctx.fillStyle = 'rgba(255,248,225,0.94)';
    panel(W / 2 - wdt / 2, 84, wdt, 42, 21); ctx.fill();
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#4a3410'; ctx.textAlign = 'center';
    ctx.fillText(S.message, W / 2, 112);
    ctx.globalAlpha = 1;
  }
  void now;
}
function drawTensionMeter() {
  if (S.mode !== 'fight' || !S.hooked) return;
  const h = S.hooked;
  const x = W - 92, y = 108, wdt = 44, hgt = 380;
  ctx.fillStyle = 'rgba(13,34,46,0.78)';
  panel(x - 16, y - 44, wdt + 32, hgt + 118, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,77,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#ffd94d'; ctx.font = '900 15px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('LINE', x + wdt / 2, y - 24);
  ctx.fillText('TENSION', x + wdt / 2, y - 6);
  // zones: slack / sweet / danger
  const zones = [[0, 0.30, '#3d7ea6'], [0.30, 0.78, '#57c785'], [0.78, 0.92, '#ffb347'], [0.92, 1.0, '#e2543e']];
  for (const z of zones) {
    ctx.fillStyle = z[2];
    const zy = y + hgt * (1 - z[1]);
    ctx.fillRect(x, zy, wdt, hgt * (z[1] - z[0]));
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.6;
  ctx.strokeRect(x, y, wdt, hgt);
  const frac = clamp(h.tension / 110, 0, 1);
  const ny = y + hgt * (1 - frac);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(x - 9, ny); ctx.lineTo(x + wdt + 9, ny); ctx.lineTo(x + wdt / 2, ny - 11);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(x - 4, ny - 2.5, wdt + 8, 5);
  ctx.font = '900 19px Georgia, serif';
  ctx.fillStyle = frac > 0.85 ? '#ff8a75' : '#fff';
  ctx.fillText(Math.round(h.tension) + '%', x + wdt / 2, y + hgt + 26);
  // distance + stamina
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '700 12.5px Georgia, serif';
  ctx.fillText('DISTANCE', x + wdt / 2, y + hgt + 48);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  panel(x - 6, y + hgt + 54, wdt + 12, 9, 4); ctx.fill();
  ctx.fillStyle = '#57c7e3';
  panel(x - 6, y + hgt + 54, Math.max(8, (wdt + 12) * clamp(1 - h.dist / 64, 0, 1)), 9, 4); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '900 15px Georgia, serif';
  ctx.fillText(h.dist.toFixed(0) + ' paces', x + wdt / 2, y + hgt + 82);
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '700 12.5px Georgia, serif';
  ctx.fillText('FISH STAMINA', x + wdt / 2, y + hgt + 100);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  panel(x - 6, y + hgt + 106, wdt + 12, 9, 4); ctx.fill();
  ctx.fillStyle = '#e88ac0';
  panel(x - 6, y + hgt + 106, Math.max(8, (wdt + 12) * clamp(h.stamina / h.maxStamina, 0, 1)), 9, 4); ctx.fill();
  // pull direction arrow over the fish
  ctx.save();
  ctx.translate(h.x, Math.max(110, h.y - h.leap * 86 - 104));
  ctx.fillStyle = h.surging > 0 ? '#e2543e' : 'rgba(13,34,46,0.85)';
  panel(-58, -19, 116, 36, 18); ctx.fill();
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '900 16px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(h.surging > 0 ? '⚠ SURGE!' : (h.pull > 0 ? 'pulling ▶ lean A' : '◀ pulling · lean D'), 0, 5);
  ctx.restore();
}

function starsText(n) { return '★'.repeat(n) + '☆'.repeat(5 - n); }
function drawCaught(now) {
  if (S.mode !== 'caught' || !S.lastCatch) return;
  const e = S.lastCatch, sp = e.sp;
  ctx.fillStyle = 'rgba(8,24,34,0.45)'; ctx.fillRect(0, 0, W, H);
  const cw = 560, ch = 430, x = W / 2 - cw / 2, y = 118;
  ctx.fillStyle = '#fff8e1';
  panel(x, y, cw, ch, 22); ctx.fill();
  ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 4; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a5a10'; ctx.font = '900 21px Georgia, serif';
  ctx.fillText(e.isNew ? '✦ NEW SPECIES FOR THE LOG! ✦' : '— LANDED! —', W / 2, y + 44);
  ctx.fillStyle = '#2c1e08'; ctx.font = '900 44px Georgia, serif';
  ctx.fillText(sp.name, W / 2, y + 92);
  ctx.fillStyle = '#e8a51e'; ctx.font = '28px Georgia, serif';
  ctx.fillText(starsText(sp.stars), W / 2, y + 128);
  // the fish, big and proud, gently bobbing
  ctx.save();
  ctx.translate(W / 2, y + 222 + Math.sin(now * 2.4) * 6);
  ctx.rotate(Math.sin(now * 1.8) * 0.05);
  drawFishShape(sp, 340, 1, now * 6);
  ctx.restore();
  ctx.fillStyle = '#4a3410'; ctx.font = '700 24px Georgia, serif';
  ctx.fillText(e.kg.toFixed(2) + ' kg   ·   ' + Math.round(18 + e.kg * 11) + ' cm', W / 2, y + 330);
  ctx.fillStyle = '#b8860b'; ctx.font = '900 30px Georgia, serif';
  ctx.fillText('🪙 +' + e.coins + ' coins', W / 2, y + 370);
  ctx.fillStyle = 'rgba(74,52,16,0.75)'; ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('Press Space / click to cast again', W / 2, y + 404);
}
function shopItems() {
  const items = [];
  for (const u of UPGRADES) {
    const lv = S.gear[u.key];
    items.push({
      icon: u.icon, name: u.name + '  Lv ' + lv + (lv >= 5 ? ' (MAX)' : ' → ' + (lv + 1)),
      note: u.note, cost: lv >= 5 ? null : Math.round(u.base * Math.pow(1.75, lv - 1)),
      buy() { S.gear[u.key]++; },
    });
  }
  for (let i = 1; i < BAITS.length; i++) {
    const b = BAITS[i];
    items.push({
      icon: b.icon, name: b.name + (S.baitOwned[i] ? '  (owned)' : ''),
      note: b.note, cost: S.baitOwned[i] ? null : b.cost,
      buy() { S.baitOwned[i] = true; S.bait = i; },
    });
  }
  return items;
}
function buyShopItem(idx) {
  const items = shopItems();
  const it = items[idx];
  if (!it || it.cost === null) { sfx.deny(); return; }
  if (S.coins < it.cost) { say('Not enough coins — the lake owes you a few more fish.', 2.6); sfx.deny(); return; }
  S.coins -= it.cost;
  it.buy();
  sfx.buy();
  say('Bought: ' + it.name, 2.4);
}
function drawShop() {
  if (S.mode !== 'shop') return;
  ctx.fillStyle = 'rgba(8,24,34,0.55)'; ctx.fillRect(0, 0, W, H);
  const cw = 760, ch = 560, x = W / 2 - cw / 2, y = 74;
  ctx.fillStyle = '#fdf3d8';
  panel(x, y, cw, ch, 22); ctx.fill();
  ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 4; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a3d10'; ctx.font = '900 38px Georgia, serif';
  ctx.fillText('🛒  Old Marta’s Tackle Shop', W / 2, y + 56);
  ctx.fillStyle = '#8a6a30'; ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('“Spend it on tackle, love — the fish respect good gear.”', W / 2, y + 84);
  ctx.fillStyle = '#b8860b'; ctx.font = '900 24px Georgia, serif';
  ctx.fillText('🪙 ' + S.coins + ' coins', W / 2, y + 118);
  const items = shopItems();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const iy = y + 138 + i * 62;
    const afford = it.cost !== null && S.coins >= it.cost;
    ctx.fillStyle = i === S.shopSel ? 'rgba(255,217,77,0.45)' : 'rgba(255,255,255,0.55)';
    panel(x + 34, iy, cw - 68, 54, 13); ctx.fill();
    ctx.strokeStyle = i === S.shopSel ? '#c9a227' : 'rgba(138,90,48,0.35)';
    ctx.lineWidth = i === S.shopSel ? 2.6 : 1.4; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = '27px serif'; ctx.fillText(it.icon, x + 52, iy + 38);
    ctx.fillStyle = '#2c1e08'; ctx.font = '900 21px Georgia, serif';
    ctx.fillText((i + 1) + '. ' + it.name, x + 96, iy + 26);
    ctx.fillStyle = 'rgba(74,52,16,0.78)'; ctx.font = 'italic 15.5px Georgia, serif';
    ctx.fillText(it.note, x + 96, iy + 47);
    ctx.textAlign = 'right';
    ctx.font = '900 21px Georgia, serif';
    ctx.fillStyle = it.cost === null ? '#7a9a6a' : afford ? '#b8860b' : '#c0392b';
    ctx.fillText(it.cost === null ? '✓' : '🪙 ' + it.cost, x + cw - 54, iy + 36);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(74,52,16,0.8)'; ctx.font = '700 16px Georgia, serif';
  ctx.fillText('↑↓ choose · Enter / click buy · B or Esc back to the boat', W / 2, y + ch - 20);
}
function drawTally() {
  if (S.mode !== 'tally') return;
  ctx.fillStyle = 'rgba(10,20,40,0.55)'; ctx.fillRect(0, 0, W, H);
  const cw = 720, ch = 580, x = W / 2 - cw / 2, y = 62;
  ctx.fillStyle = '#fff8e1';
  panel(x, y, cw, ch, 22); ctx.fill();
  ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 4; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a3d10'; ctx.font = '900 40px Georgia, serif';
  ctx.fillText('🌅  Dusk on Willowmere', W / 2, y + 58);
  const speciesCount = Object.keys(S.collection).length;
  const score = S.earned + speciesCount * 40 + S.caught.length * 12;
  const grade = score >= 1500 ? 'S — Legend of the Lake' : score >= 950 ? 'A — Master Angler'
    : score >= 580 ? 'B — Fine Fisher' : score >= 300 ? 'C — Honest Day' : 'D — The fish thank you';
  ctx.fillStyle = '#b8860b'; ctx.font = '900 30px Georgia, serif';
  ctx.fillText(grade, W / 2, y + 102);
  ctx.fillStyle = '#2c1e08'; ctx.font = '700 22px Georgia, serif';
  ctx.fillText('🧺 ' + S.caught.length + ' fish landed    📖 ' + speciesCount + '/10 species    🪙 ' + S.earned + ' coins earned', W / 2, y + 142);
  if (S.best) {
    ctx.font = 'italic 19px Georgia, serif'; ctx.fillStyle = '#6a4d18';
    ctx.fillText('Best catch: ' + S.best.sp.name + ', ' + S.best.kg.toFixed(2) + ' kg — worth ' + S.best.coins + ' coins', W / 2, y + 174);
  }
  // the day's log, best first
  const rows = [...S.caught].sort((a, b) => b.coins - a.coins).slice(0, 6);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a5a10'; ctx.font = '900 17px Georgia, serif';
  ctx.fillText('THE DAY’S LOG', x + 56, y + 214);
  if (!rows.length) {
    ctx.fillStyle = '#6a4d18'; ctx.font = 'italic 19px Georgia, serif';
    ctx.fillText('An empty creel… but what a sunset. Tomorrow, then.', x + 56, y + 252);
  }
  rows.forEach((e, i) => {
    const ry = y + 246 + i * 40;
    ctx.save(); ctx.translate(x + 96, ry - 7); drawFishShape(e.sp, 62, 1, i * 1.7); ctx.restore();
    ctx.fillStyle = '#2c1e08'; ctx.font = '700 19px Georgia, serif';
    ctx.fillText(e.sp.name, x + 150, ry);
    ctx.fillStyle = '#e8a51e'; ctx.font = '16px Georgia, serif';
    ctx.fillText(starsText(e.sp.stars), x + 372, ry);
    ctx.fillStyle = '#6a4d18'; ctx.font = '18px Georgia, serif';
    ctx.fillText(e.kg.toFixed(2) + ' kg', x + 492, ry);
    ctx.fillStyle = '#b8860b'; ctx.font = '900 19px Georgia, serif'; ctx.textAlign = 'right';
    ctx.fillText('🪙 ' + e.coins, x + cw - 56, ry);
    ctx.textAlign = 'left';
  });
  // collection silhouettes
  const cy = y + ch - 74;
  ctx.fillStyle = '#8a5a10'; ctx.font = '900 15px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText('COLLECTION', x + 56, cy - 26);
  SPECIES.forEach((sp, i) => {
    const sx = x + 84 + i * 62;
    ctx.save(); ctx.translate(sx, cy + 8);
    drawFishShape(sp, 52, 1, i, S.collection[sp.name] ? 1 : 0.16);
    ctx.restore();
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a3d10'; ctx.font = '900 20px Georgia, serif';
  ctx.fillText('Press R for a new dawn', W / 2, y + ch - 16);
}
function drawHelp() {
  if (!S.help && !S.paused) return;
  ctx.fillStyle = 'rgba(8,24,34,0.62)'; ctx.fillRect(0, 0, W, H);
  const cw = 680, ch = 500, x = W / 2 - cw / 2, y = 104;
  ctx.fillStyle = '#fff8e1'; panel(x, y, cw, ch, 22); ctx.fill();
  ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 4; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a3d10'; ctx.font = '900 36px Georgia, serif';
  ctx.fillText(S.paused && !S.help ? '⏸  Paused' : '🎣  How to fish Willowmere', W / 2, y + 58);
  const lines = [
    '🖱  Mouse aims · HOLD Space / mouse to charge, release to cast',
    'A / D — row the boat along the shore',
    '1–4 — choose bait    ·    Z / X — set hook depth',
    '👀 Watch the bobber: nibbles first, then the red !',
    '⚡ Strike with Space / click the instant the ! appears',
    '🎣 HOLD to reel. Keep tension in the green!',
    '⚠ When it SURGES, let go — reeling then snaps the line',
    '◀ ▶ Lean A / D against the fish’s pull to steady tension',
    '🛒 B — Old Marta’s shop: rods, line, reels, fancy bait',
    '🌅 One day, 06:00 to 20:00. Fill the log before dusk!',
    'The deep holds legends. Bring a glow lure and courage.',
  ];
  ctx.textAlign = 'left';
  ctx.fillStyle = '#2c1e08'; ctx.font = '600 20px Georgia, serif';
  lines.forEach((ln, i) => ctx.fillText(ln, x + 52, y + 112 + i * 34));
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(74,52,16,0.8)'; ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText(S.help ? 'Press H or Esc to return to the water' : 'Press P to resume', W / 2, y + ch - 24);
}
function render(nowMs) {
  const now = nowMs / 1000;
  ctx.save();
  if (S.shake > 0) ctx.translate(rr(-S.shake, S.shake), rr(-S.shake, S.shake));
  const pal = skyPalette();
  drawSky(pal, now);
  drawWater(pal, now);
  // free fish, deep ones first
  const sorted = [...S.fish].sort((a, b) => b.depth01 - a.depth01);
  for (const f of sorted) {
    ctx.save();
    ctx.translate(f.x, fishY(f) + Math.sin(f.phase * 0.7) * 4);
    drawFishShape(f.sp, f.len, f.dir, f.phase, 0.92);
    ctx.restore();
  }
  // hooked fish
  if (S.mode === 'fight' && S.hooked) {
    const h = S.hooked;
    const leapY = h.leap > 0 ? Math.sin(h.leap * Math.PI) * 86 : 0;
    ctx.save();
    ctx.translate(h.x, h.y - leapY);
    ctx.rotate(h.leap > 0 ? -0.55 + (1 - h.leap) * 1.1 : Math.sin(now * 7) * 0.10);
    drawFishShape(h.fish.sp, h.fish.len * 1.35, h.pull > 0 ? 1 : -1, now * 11);
    ctx.restore();
    if (leapY > 8 && rnd() < 0.5) splash(h.x, SURFACE, 3);
  }
  const tip = drawBoatAndAngler(now);
  drawLine(tip, now);
  // ripples + particles + floaters
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
  for (const r of S.ripples) {
    ctx.globalAlpha = clamp(1 - r.t / 1.15, 0, 1);
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.26, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const p of S.particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of S.floaters) {
    ctx.globalAlpha = clamp(1.6 - f.t, 0, 1);
    ctx.font = '900 ' + f.size + 'px Georgia, serif';
    ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(40,26,4,0.75)'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (S.flash > 0) {
    ctx.fillStyle = `rgba(255,240,190,${S.flash * 0.7})`;
    ctx.fillRect(0, 0, W, H);
  }
  drawHUD(now);
  drawTensionMeter();
  drawCaught(now);
  drawShop();
  drawTally();
  drawHelp();
}

/* ---------------- input ---------------- */
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
function pressAction() {
  audio();
  if (S.help) { S.help = false; return; }
  if (S.paused) { S.paused = false; return; }
  if (S.mode === 'aim') startCharge();
  else if (S.mode === 'wait' || S.mode === 'bite') tryHook();
  else if (S.mode === 'caught') { S.mode = 'aim'; S.lastCatch = null; }
}
function releaseAction() {
  if (S.mode === 'charge') releaseCast();
}
canvas.addEventListener('mousemove', e => {
  mouse = { ...mouse, ...canvasPos(e) };
  if (S.mode === 'aim' || S.mode === 'charge') {
    const tip = rodTip();
    const ang = Math.atan2(mouse.y - tip.handY, mouse.x - tip.handX);
    if (mouse.x > tip.handX + 30) S.aimAngle = clamp(ang, -1.25, -0.18);
  }
});
canvas.addEventListener('mousedown', e => {
  mouse.down = true;
  const p = canvasPos(e);
  if (S.mode === 'shop') {
    const cw = 760, x = W / 2 - cw / 2, y = 74;
    for (let i = 0; i < shopItems().length; i++) {
      const iy = y + 138 + i * 62;
      if (p.x > x + 34 && p.x < x + cw - 34 && p.y > iy && p.y < iy + 54) { S.shopSel = i; buyShopItem(i); return; }
    }
    return;
  }
  pressAction();
});
window.addEventListener('mouseup', () => { mouse.down = false; releaseAction(); });
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (e.repeat) { keys[k] = true; return; }
  keys[k] = true;
  audio();
  if (k === 'm') { S.muted = !S.muted; say(S.muted ? 'Sound off.' : 'Sound on.', 1.6); return; }
  if (k === 'h') { S.help = !S.help; return; }
  if (k === 'p') { S.paused = !S.paused; return; }
  if (k === 'escape') {
    if (S.help) S.help = false;
    else if (S.mode === 'shop') S.mode = S.prevMode === 'shop' ? 'aim' : S.prevMode;
    else if (S.mode === 'wait') { S.mode = 'aim'; S.bobber = null; S.interested = null; say('Reeled in. Cast again when ready.', 2.2); }
    return;
  }
  if (S.help || S.paused) return;
  if (k === 'r' && S.mode === 'tally') { resetDay(); return; }
  if (k === 'b') {
    if (S.mode === 'shop') S.mode = 'aim';
    else if (S.mode === 'aim' || S.mode === 'caught') { S.prevMode = S.mode; S.mode = 'shop'; }
    return;
  }
  if (S.mode === 'shop') {
    const n = shopItems().length;
    if (k === 'arrowup' || k === 'w') S.shopSel = (S.shopSel + n - 1) % n;
    if (k === 'arrowdown' || k === 's') S.shopSel = (S.shopSel + 1) % n;
    if (k === 'enter') buyShopItem(S.shopSel);
    const num = parseInt(k, 10);
    if (num >= 1 && num <= n) { S.shopSel = num - 1; buyShopItem(num - 1); }
    return;
  }
  if (k >= '1' && k <= '4') {
    const i = parseInt(k, 10) - 1;
    if (S.baitOwned[i]) { S.bait = i; say(BAITS[i].icon + ' ' + BAITS[i].name + ' on the hook.', 1.8); }
    else say(BAITS[i].name + ' is in Marta’s shop (B) for ' + BAITS[i].cost + ' coins.', 2.4);
    return;
  }
  if (k === 'z') { S.depthSel = clamp(S.depthSel - 0.16, 0, 1); return; }
  if (k === 'x') { S.depthSel = clamp(S.depthSel + 0.16, 0, 1); return; }
  if (k === ' ') pressAction();
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (k === ' ') releaseAction();
});
function resetDay() {
  S.mode = 'aim'; S.time = 0; S.coins = 25; S.earned = 0;
  S.caught = []; S.collection = {}; S.best = null; S.lastCatch = null;
  S.bait = 0; S.baitOwned = [true, false, false, false];
  S.gear = { rod: 1, line: 1, reel: 1 };
  S.hooked = null; S.bobber = null; S.lure = null; S.castCount = 0;
  stockLake();
  say('Dawn again. The lake is glass, the fish are hungry.', 3.4);
}

/* ---------------- screenshot scenes (real renders of this code) ---------------- */
function seedCatch(spIdx, kg, coins) {
  const sp = SPECIES[spIdx];
  const e = { sp, kg, coins, isNew: !S.collection[sp.name] };
  S.collection[sp.name] = (S.collection[sp.name] || 0) + 1;
  S.caught.push(e); S.earned += coins;
  if (!S.best || coins > S.best.coins) S.best = e;
  return e;
}
function setupShot() {
  stockLake();
  if (SHOT === 'cover') {
    S.time = DAY_SECONDS * 0.80;               // golden hour
    S.coins = 342;
    seedCatch(1, 0.72, 18); seedCatch(2, 0.94, 34); seedCatch(3, 1.86, 72);
    seedCatch(4, 2.40, 74); seedCatch(0, 0.21, 6); seedCatch(5, 3.10, 132); seedCatch(1, 0.55, 14);
    S.bait = 2; S.baitOwned = [true, true, true, false];
    S.gear = { rod: 3, line: 2, reel: 2 };
    S.depthSel = 0.55; S.boatX = 318; S.aimAngle = -0.52;
    const sp = SPECIES[3];                     // a big Amber Trout, mid-fight
    const f = makeFish(sp, 860, 0.30); f.kg = 2.05; f.len = 96;
    S.hooked = {
      fish: f, dist: 21, startDist: 38, tension: 63,
      stamina: 62, maxStamina: 110, surgeT: 9, surging: 0,
      pull: 1, pullT: 9, x: 862, y: SURFACE + 54, leap: 0.80, reelAcc: 0,
    };
    S.mode = 'fight';
    splash(862, SURFACE, 34); splash(790, SURFACE, 16); splash(940, SURFACE, 14);
    floater(560, 210, 'Amber Trout on the line!', '#ffd94d', 27);
    say('Golden hour — the big ones feed now.', 99);
  } else if (SHOT === 'rare') {
    S.time = DAY_SECONDS * 0.93;               // dusk
    S.coins = 618;
    seedCatch(1, 0.72, 18); seedCatch(2, 0.94, 34); seedCatch(3, 1.86, 72);
    seedCatch(5, 3.10, 132); seedCatch(7, 4.60, 210); seedCatch(6, 1.90, 118);
    S.bait = 3; S.baitOwned = [true, true, true, true];
    S.gear = { rod: 3, line: 3, reel: 3 };
    S.boatX = 318;
    S.lastCatch = seedCatch(9, 5.84, 1240);    // Old Lanternfish!
    S.lastCatch.isNew = true;
    S.mode = 'caught';
  } else if (SHOT === 'shop') {
    S.time = DAY_SECONDS * 0.45;
    S.coins = 486;
    seedCatch(1, 0.72, 18); seedCatch(3, 1.86, 72); seedCatch(4, 2.40, 74); seedCatch(5, 3.10, 132);
    S.baitOwned = [true, true, false, false];
    S.gear = { rod: 2, line: 2, reel: 1 };
    S.shopSel = 4;
    S.mode = 'shop';
  } else if (SHOT === 'tally') {
    S.time = DAY_SECONDS;
    S.coins = 1092;
    seedCatch(9, 5.84, 1240); seedCatch(8, 2.46, 342); seedCatch(7, 4.60, 210);
    seedCatch(5, 3.10, 132); seedCatch(3, 1.86, 72); seedCatch(4, 2.40, 74);
    seedCatch(2, 0.94, 34); seedCatch(1, 0.72, 18); seedCatch(6, 1.90, 118); seedCatch(0, 0.21, 6);
    S.mode = 'tally';
  }
}

/* ---------------- boot + loop ---------------- */
stockLake();
if (SHOT) setupShot();
else say('Dawn on Willowmere. Aim with the mouse, hold Space to cast!', 4.5);
let lastMs = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
  lastMs = nowMs;
  update(dt);
  render(nowMs);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
