"use strict";
// Snowmobile Rescue v0.2.0: the NYC map from mapprototype/ plus the rescue loop
// from prototype/. Visit all five boroughs, get back to Pier 60, and don't run
// out of fuel or hearts, or get caught by the yeti.
// Sprites live in sprites.js, extra HUD pieces in hud.js.
const DEBUG = new URLSearchParams(location.search).has("debug");
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");

function resize() {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
}
addEventListener("resize", resize);
resize();

const keys = {};
addEventListener("keydown", e => {
  keys[e.key.toLowerCase()] = true;
  if (e.key.startsWith("Arrow") || e.key === " ") e.preventDefault();
  if (e.key === " " && !e.repeat) boost();
  if (e.key.toLowerCase() === "r" && !e.repeat && map) newRun();
  if (DEBUG && e.key.toLowerCase() === "n" && !e.repeat) jumpToNextDebugPoint();
});
addEventListener("keyup", e => { keys[e.key.toLowerCase()] = false; });
const held = (...names) => names.some(n => keys[n]);

// Filled in once assets/map/nyc.json loads.
let map = null;
let WORLD_W = 0, WORLD_H = 0;
let trees = [];
let scenery = [];       // decorative props on the land, sorted by y
let SNOW_TEX = null;    // canvas patterns, built once the map loads
let ICE_TEX = null;
let visited = new Set();
let won = false;

// Debug: points just south of each landmark's pad (outside it, so a jump
// doesn't count as a visit). N cycles through them, facing the pad.
let debugPoints = [];
let debugIndex = -1;
function jumpToNextDebugPoint() {
  if (!debugPoints.length) return;
  debugIndex = (debugIndex + 1) % debugPoints.length;
  const p = debugPoints[debugIndex];
  player.x = p.x;
  player.y = p.y;
  player.angle = -Math.PI / 2;
  player.speed = 0;
  player.vx = player.vy = 0;
}
let onTrail = null; // the trail under the player, set each frame
const camera = { x: 0, y: 0 };
// speed is what the engine pushes along the heading; vx/vy is how you actually move.
const player = { x: 0, y: 0, r: 16, angle: Math.PI / 2, speed: 0, vx: 0, vy: 0 };

const TURN = 3;       // radians per second
const ACCEL = 300;    // px/s^2
const BRAKE = 500;    // px/s^2
const FRICTION = 120; // px/s^2
const MAX_SPEED = 400;

// Snow (boroughs) grips; ice (everything else) slides.
const LAND_GRIP = 12;    // how fast velocity swings to match the heading, 1/s
const ICE_GRIP = 1.2;
const ICE_TURN = 0.6;    // turn rate multiplier on ice
const ICE_FRICTION = 30; // you coast much longer on ice

// Trails (roads and ferry lanes) are fast: a small top-speed bonus while on one.
const TRAIL_SPEED = 80;

const FOREST_BAND = 500; // impassable forest along the world edge, px
const BOUNCE = 0.4;      // speed kept after hitting the forest

// Boost: each Space press spends one fuel segment.
const FUEL_SEGMENTS = 10;
const BOOST_TIME = 0.8;
const BOOST_SPEED = 750;
const BOOST_KICK = 250;
// Food pickups are drawn as cartoon NYC food, FOOD_SIZE px across.
const FOOD_SIZE = 110;
const FOOD_REACH = FOOD_SIZE * 0.4; // how close you must get to eat it
const FOOD_ICONS = ["pizza", "bagel", "hot-dog", "pretzel", "pastrami", "dumplings", "cannoli", "black-and-white"];
let fuel = FUEL_SEGMENTS;
let boostLeft = 0;

// ---------- gameplay tuning ----------
const IDLE_DRAIN = 0.02;     // fuel segments per second, even standing still
const DRIVE_DRAIN = 0.06;    // extra per second at top speed
const UPHILL_DRAIN = 1.0;    // heading due north burns (1 + this) times as much
const DOWNHILL_SAVE = 0.5;   // heading due south burns (1 - this) times as much
const SLOPE_SPEED = 60;      // top speed +/- this going south/north
const RESCUE_FUEL = 2;
const CAN_FUEL = 3;
const PEOPLE_ON_MAP = 6;
const PERSON_NEAR = 1200, PERSON_FAR = 4500, PERSON_LOST = 9000;
const MAX_HEARTS = 3;
const HIT_INVULN = 1.5;      // seconds of blinking after a crash
const OBSTACLES_ON_TRAILS = 120, OBSTACLES_ON_LAND = 140;
const RANDOM_CANS = 45, RANDOM_FOOD = 14, RAMPS = 45, ICE_PATCHES = 50;
const RAMP_KICK = 220, AIR_TIME = 0.7;
const YETI_DELAY = 15;     // seconds before the yeti wakes
const YETI_SPEED = 300, YETI_SPEEDUP = 1.5, YETI_MAX = 380;
const YETI_SPAWN = 2800, YETI_LEASH = 5500, YETI_REACH = 40;

// Drift: hold Down while moving. Hold it long enough and letting go gives a free kick.
const DRIFT_GRIP = 1.5, DRIFT_TURN = 1.8, DRIFT_DRAG = 60, DRIFT_MIN_SPEED = 80;
const DRIFT_KICK_TIME = 0.8, DRIFT_KICK = 150;
let driftTime = 0, skids = [], spray = [];

// ---------- run state ----------
let state = "play";          // "play" | "won" | "lost"
let reason = null;           // why the run was lost
let endedAt = 0, runTime = 0;
let hearts = MAX_HEARTS, invuln = 0, hitAt = null, airLeft = 0, camShake = 0;
let rescued = 0;
let pickups = [], people = [], obstacles = [], ramps = [], patches = [], popups = [];
let yeti = null;
let best = { time: null, rescued: 0 }, newBest = false;
try { best = { ...best, ...JSON.parse(localStorage.getItem("snowmobile-best") || "{}") }; } catch {}

// ---------- HUD state ----------
let clock = 0;            // seconds since the map loaded
// Fuel bar, fighting-game style: slanted segments in a dark frame (screen px).
const BAR = { x: 20, y: 42, segW: 26, segH: 20, gap: 3, skew: 8 };
const segX = i => BAR.x + 10 + i * (BAR.segW + BAR.gap);
let chunks = [];          // spent segments flying off the bar
let sparks = [];
let barShake = 0;         // seconds of shake left after a boost
let segFlash = [];        // per-segment white flash time left
const visitedAt = {};     // borough id -> clock time it was visited
let toast = null;         // { title, sub, t }

function boost() {
  if (!map || state !== "play" || fuel < 1) return;
  const seg = Math.ceil(fuel) - 1; // the top segment, possibly part-full
  fuel -= 1;
  boostLeft = BOOST_TIME;
  player.speed += BOOST_KICK;
  // The spent segment breaks off and flies away.
  const x = segX(seg), y = BAR.y;
  chunks.push({ x, y, vx: 140 + Math.random() * 120, vy: -280 - Math.random() * 100,
                rot: 0, vr: 5 + Math.random() * 5, t: 0 });
  for (let k = 0; k < 8; k++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 120 + Math.random() * 220;
    sparks.push({ x: x + BAR.segW / 2, y: y + BAR.segH / 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0 });
  }
  segFlash[seg] = 0.18;
  barShake = 0.25;
}

function addFuel(n) {
  const was = fuel;
  fuel = Math.min(FUEL_SEGMENTS, fuel + n);
  for (let i = Math.floor(was); i < Math.ceil(fuel); i++) segFlash[i] = 0.18; // refilled segments flash white
  return Math.round(fuel - was);
}

// Eating food tops the fuel bar back up to full. Each food spot can be eaten once.
function eat(it) {
  it.eaten = true;
  const got = addFuel(FUEL_SEGMENTS);
  const dish = it.icon ? it.icon.replace(/-/g, " ") : "food";
  toast = { title: `Ate ${dish}!`, t: clock,
            sub: `${it.name}  ·  ` + (got > 0 ? `fuel refilled (+${got})` : "fuel already full") };
}

function popup(text, x, y, color = "#2a8a4a") { popups.push({ text, x, y, t: 1.3, color }); }

// ---------- random layout ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const inPlay = (x, y, m = 100) => x > FOREST_BAND + m && x < WORLD_W - FOREST_BAND - m &&
                                  y > FOREST_BAND + m && y < WORLD_H - FOREST_BAND - m;
// Keep random stuff off the landmarks, the start and the fixed pickups.
function clearSpot(x, y, pad = 300) {
  if (Math.hypot(x - map.start.x, y - map.start.y) < map.start.r + pad + 600) return false;
  if (map.boroughs.some(b => Math.hypot(x - b.goal.x, y - b.goal.y) < b.goal.r + pad)) return false;
  return !map.items.some(it => Math.hypot(x - it.x, y - it.y) < pad);
}
function landPoint() {
  for (let k = 0; k < 400; k++) {
    const x = rnd(FOREST_BAND, WORLD_W - FOREST_BAND), y = rnd(FOREST_BAND, WORLD_H - FOREST_BAND);
    if (boroughAt(x, y) && clearSpot(x, y) && !map.airports.some(a => pointInPoly(x, y, a.poly))) return { x, y };
  }
  return { x: map.start.x + 1500, y: map.start.y };
}
function trailPoint(spread = 0.25) {
  const runs = map.trails.filter(t => t.level !== "ferry");
  const total = runs.reduce((s, t) => s + t.len, 0);
  for (let k = 0; k < 100; k++) {
    let s = Math.random() * total, t = runs[0];
    for (const r of runs) { if (s < r.len) { t = r; break; } s -= r.len; }
    const p = pointAt(t, s), off = rnd(-spread, spread) * t.width;
    const x = p.x - Math.sin(p.a) * off, y = p.y + Math.cos(p.a) * off;
    if (inPlay(x, y) && clearSpot(x, y)) return { x, y, a: p.a };
  }
  return { ...landPoint(), a: 0 };
}
function spawnPerson() {
  for (let k = 0; k < 60; k++) {
    const a = Math.random() * Math.PI * 2, d = rnd(PERSON_NEAR, PERSON_FAR);
    const x = player.x + Math.cos(a) * d, y = player.y + Math.sin(a) * d;
    if (inPlay(x, y, 200) && clearSpot(x, y, 200)) return { x, y, r: 24 };
  }
  return { ...landPoint(), r: 24 };
}

function newRun() {
  state = "play"; reason = null; runTime = 0; newBest = false;
  hearts = MAX_HEARTS; invuln = 0; hitAt = null; airLeft = 0; camShake = 0;
  fuel = FUEL_SEGMENTS; boostLeft = 0; rescued = 0;
  visited = new Set(); won = false;
  for (const k in visitedAt) delete visitedAt[k];
  chunks = []; sparks = []; popups = []; yeti = null; skids = []; spray = []; driftTime = 0;
  Object.assign(player, { x: map.start.x, y: map.start.y + map.start.r + 120, angle: Math.PI / 2, speed: 0, vx: 0, vy: 0 });

  pickups = map.items.map(it => ({ ...it, eaten: false }));
  for (let i = 0; i < RANDOM_CANS; i++) pickups.push({ type: "fuel", name: "Fuel can", ...landOrIce() });
  const extra = ["bagel", "pretzel", "black-and-white"];
  for (let i = 0; i < RANDOM_FOOD; i++) {
    const icon = extra[i % extra.length];
    pickups.push({ type: "food", name: "Street food", icon, img: foodImg(icon), ...landPoint() });
  }
  for (const it of pickups) if (it.icon && !it.img) it.img = foodImg(it.icon);

  obstacles = [];
  for (let i = 0; i < OBSTACLES_ON_TRAILS; i++) {
    const p = trailPoint();
    obstacles.push(Math.random() < 0.6 ? { kind: "taxi", r: 46, ...p, a: p.a + (Math.random() < 0.5 ? 0 : Math.PI) }
                                      : { kind: "pothole", r: 34, ...p });
  }
  for (let i = 0; i < OBSTACLES_ON_LAND; i++) {
    const p = landPoint();
    obstacles.push(Math.random() < 0.5 ? { kind: "cart", r: 40, ...p } : { kind: "pigeons", r: 38, seed: Math.random() * 100, ...p });
  }
  ramps = [];
  for (let i = 0; i < RAMPS; i++) {
    const p = i < 30 ? trailPoint(0.1) : { ...landPoint(), a: Math.random() * Math.PI * 2 };
    // Ramps on trails face downhill (south).
    if (i < 30 && Math.sin(p.a) < 0) p.a += Math.PI;
    ramps.push({ ...p, r: 55, cool: 0 });
  }
  patches = [];
  for (let i = 0; i < ICE_PATCHES; i++) {
    const rx = rnd(150, 320);
    patches.push({ ...landPoint(), rx, ry: rx * rnd(0.45, 0.7) });
  }
  people = Array.from({ length: PEOPLE_ON_MAP }, spawnPerson);
  toast = { title: "Visit all 5 boroughs!", sub: "Rescue stranded people for fuel, then race back to Pier 60", t: clock, dur: 4 };
}
function landOrIce() {
  for (let k = 0; k < 100; k++) {
    const x = rnd(FOREST_BAND, WORLD_W - FOREST_BAND), y = rnd(FOREST_BAND, WORLD_H - FOREST_BAND);
    if (inPlay(x, y) && clearSpot(x, y)) return { x, y };
  }
  return landPoint();
}
const foodImgs = {};
function foodImg(icon) {
  if (!foodImgs[icon]) { foodImgs[icon] = new Image(); foodImgs[icon].src = `assets/food/${icon}.svg`; }
  return foodImgs[icon];
}

// Pre-rendered sprites from tools/build_sprites.py (`make sprites`). The snowmobile
// comes in 12 headings (0 = east, clockwise, 30 degrees apart), anchored at (32, 38)
// in a 64 box. The yeti faces right with its feet at (100, 188) in a 200 box.
// If an image hasn't loaded, the canvas drawings in sprites.js stand in.
const loadImg = src => { const im = new Image(); im.src = src; return im; };
const imgReady = im => im && im.complete && im.naturalWidth > 0;
const SLED_IMGS = Array.from({ length: 12 }, (_, i) => loadImg(`assets/sprites/snowmobile-${String(i * 30).padStart(3, "0")}.svg`));
const YETI_IMGS = { run1: loadImg("assets/sprites/yeti-run-1.svg"), run2: loadImg("assets/sprites/yeti-run-2.svg"),
                    grab: loadImg("assets/sprites/yeti-grab.svg") };
const SLED_BOX = 104;  // drawn size of the 64 px sled image
const YETI_BOX = 140;  // drawn size of the 200 px yeti image

function drawPlayerSprite(opts) {
  const deg = ((player.angle * 180 / Math.PI) % 360 + 360) % 360;
  const im = SLED_IMGS[Math.round(deg / 30) % 12];
  if (!imgReady(im)) return drawSnowmobile(player, opts);
  const k = SLED_BOX / 64, lift = 40 * opts.air, sc = 1 + 0.3 * opts.air;
  ctx.save();
  shadowEllipse(player.x + 4, player.y + 4, 30 * (1 - 0.3 * opts.air), 12 * (1 - 0.3 * opts.air));
  if (opts.trailColor) {
    ctx.strokeStyle = opts.trailColor; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(player.x, player.y, 44, 22, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (opts.blink) ctx.globalAlpha = 0.35;
  if (opts.boost) {
    // Exhaust flame out the back, opposite the heading.
    const bx = player.x - Math.cos(player.angle) * 30, by = player.y - lift - Math.sin(player.angle) * 14;
    for (const [col, r] of [["#ff8a1a", 13], ["#ffe14a", 7]]) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(bx + (Math.random() - 0.5) * 6, by + (Math.random() - 0.5) * 6, r * (0.8 + Math.random() * 0.4), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.translate(player.x, player.y - lift);
  ctx.scale(sc, sc);
  ctx.drawImage(im, -32 * k, -38 * k, SLED_BOX, SLED_BOX);
  ctx.restore();
}

function drawYetiSprite() {
  const caught = state === "lost" && reason === "yeti";
  const im = caught ? YETI_IMGS.grab : Math.floor(clock * 6) % 2 ? YETI_IMGS.run1 : YETI_IMGS.run2;
  if (!imgReady(im)) return drawYeti(yeti, clock);
  const k = YETI_BOX / 200;
  ctx.save();
  ctx.translate(yeti.x, yeti.y);
  if (yeti.vx < 0) ctx.scale(-1, 1);
  ctx.drawImage(im, -100 * k, -188 * k, YETI_BOX, YETI_BOX);
  ctx.restore();
}

function endRun(how, why = null) {
  if (state !== "play") return;
  state = how; reason = why; endedAt = clock;
  if (how === "won" && (best.time == null || runTime < best.time)) { best.time = runTime; newBest = true; }
  if (rescued > best.rescued) best.rescued = rescued;
  try { localStorage.setItem("snowmobile-best", JSON.stringify(best)); } catch {}
}

function crash(o) {
  // Push the sled out of the obstacle and bounce it back.
  const dx = player.x - o.x, dy = player.y - o.y, d = Math.hypot(dx, dy) || 1;
  const nx = dx / d, ny = dy / d;
  player.x = o.x + nx * (o.r + player.r + 1);
  player.y = o.y + ny * (o.r + player.r + 1);
  const vn = player.vx * nx + player.vy * ny;
  if (vn < 0) { player.vx -= 2 * vn * nx; player.vy -= 2 * vn * ny; }
  player.vx *= 0.35; player.vy *= 0.35;
  player.speed = Math.hypot(player.vx, player.vy);
  if (invuln > 0) return;
  hearts -= 1; hitAt = clock; invuln = HIT_INVULN; camShake = 0.35;
  const names = { taxi: "Taxi!", pothole: "Pothole!", cart: "Hot-dog cart!", pigeons: "Pigeons!" };
  popup(`-1 ♥  ${names[o.kind]}`, player.x, player.y - 70, "#e0402e");
  if (o.kind === "pigeons") o.flyT = 0;
  if (hearts <= 0) endRun("lost", "hearts");
}

// The yeti wakes after a while, behind you, and chases you down. It ignores terrain.
function updateYeti(dt) {
  if (!yeti) {
    if (runTime < YETI_DELAY) return;
    const a = player.angle + Math.PI;
    yeti = { x: player.x + Math.cos(a) * YETI_SPAWN, y: player.y + Math.sin(a) * YETI_SPAWN, vx: 0, vy: 0, speed: YETI_SPEED };
    toast = { title: "The Yeti is awake!", sub: "It's coming for you. Keep moving!", t: clock };
  }
  yeti.speed = Math.min(YETI_MAX, yeti.speed + YETI_SPEEDUP * dt);
  let dx = player.x - yeti.x, dy = player.y - yeti.y, d = Math.hypot(dx, dy);
  if (d > YETI_LEASH) {
    // Too far behind: it cuts through the woods and pops up closer.
    const a = Math.atan2(-dy, -dx);
    yeti.x = player.x + Math.cos(a) * 3500; yeti.y = player.y + Math.sin(a) * 3500;
    dx = player.x - yeti.x; dy = player.y - yeti.y; d = Math.hypot(dx, dy);
  }
  const wob = Math.sin(clock * 2) * 0.25, a = Math.atan2(dy, dx) + wob;
  yeti.vx = Math.cos(a) * yeti.speed; yeti.vy = Math.sin(a) * yeti.speed;
  yeti.x += yeti.vx * dt; yeti.y += yeti.vy * dt;
  yeti.x = Math.max(FOREST_BAND, Math.min(WORLD_W - FOREST_BAND, yeti.x));
  yeti.y = Math.max(FOREST_BAND, Math.min(WORLD_H - FOREST_BAND, yeti.y));
  if (d < YETI_REACH + player.r && airLeft <= 0) endRun("lost", "yeti");
}

function updateHudEffects(dt) {
  const G = 1100;
  for (const c of chunks) { c.t += dt; c.vy += G * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt; }
  chunks = chunks.filter(c => c.t < 1.1);
  for (const s of sparks) { s.t += dt; s.vy += G * 0.6 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  sparks = sparks.filter(s => s.t < 0.5);
  barShake = Math.max(0, barShake - dt);
  segFlash = segFlash.map(f => Math.max(0, (f || 0) - dt));
  if (toast && clock - toast.t > (toast.dur || 2.6)) toast = null;
}

// ---------- map helpers ----------

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function boroughAt(x, y) {
  for (const b of map.boroughs) if (b.polys.some(p => pointInPoly(x, y, p))) return b;
  return null;
}

function distToSegment(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

function trailAt(x, y) {
  for (const t of map.trails) {
    const b = t.box;
    if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
    for (let i = 0; i < t.pts.length - 1; i++) {
      if (distToSegment(x, y, t.pts[i], t.pts[i + 1]) < t.width / 2) return t;
    }
  }
  return null;
}

// Seeded random, so the scenery is the same on every load.
function mulberry(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Chaikin corner cutting: turns the road polylines into smooth curves (keeps the ends).
function smoothLine(pts, iters = 3) {
  for (let k = 0; k < iters; k++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}

// Position and heading at distance s along a trail.
function pointAt(t, s) {
  const c = t.cum;
  s = Math.max(0, Math.min(t.len, s));
  let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
  const [ax, ay] = t.pts[lo], [bx, by] = t.pts[hi];
  const f = (s - c[lo]) / (c[hi] - c[lo] || 1);
  return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, a: Math.atan2(by - ay, bx - ax) };
}

// A tile that repeats seamlessly: stamps near an edge are also drawn wrapped around.
function makeTile(size, seed, base, paint) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const rand = mulberry(seed);
  const wrap = (x, y, stamp) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      g.save(); g.translate(x + dx, y + dy); stamp(); g.restore();
    }
  };
  paint(g, rand, wrap, size);
  return ctx.createPattern(c, "repeat");
}

function blob(g, rx, ry, color) {
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, color);
  gr.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
  g.scale(1, ry / rx);
  g.fillStyle = gr;
  g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
}

function makeTextures() {
  // Land: soft drift shadows, wind ripples and sparkle.
  SNOW_TEX = makeTile(512, 7, LAND_SNOW, (g, rand, wrap, S) => {
    for (let i = 0; i < 14; i++) {
      const rx = 60 + rand() * 130, ry = rx * (0.3 + rand() * 0.3);
      wrap(rand() * S, rand() * S, () => blob(g, rx, ry, "rgba(160,190,225,0.22)"));
    }
    g.lineCap = "round";
    for (let i = 0; i < 46; i++) {
      const len = 30 + rand() * 60, bow = 5 + rand() * 9;
      wrap(rand() * S, rand() * S, () => {
        g.lineWidth = 2;
        g.strokeStyle = "rgba(140,170,210,0.35)";
        g.beginPath(); g.moveTo(-len / 2, 0); g.quadraticCurveTo(0, -bow, len / 2, 0); g.stroke();
        g.strokeStyle = "#fff";
        g.beginPath(); g.moveTo(-len / 2, -3); g.quadraticCurveTo(0, -bow - 3, len / 2, -3); g.stroke();
      });
    }
    for (let i = 0; i < 160; i++) {
      const r = 0.8 + rand() * 1.6, blue = rand() < 0.35;
      wrap(rand() * S, rand() * S, () => {
        g.fillStyle = blue ? "rgba(130,170,220,0.55)" : "#fff";
        g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      });
    }
  });
  // Ice: clear dark patches, polish streaks, hairline cracks and trapped bubbles.
  ICE_TEX = makeTile(640, 11, ICE, (g, rand, wrap, S) => {
    for (let i = 0; i < 9; i++) {
      const rx = 80 + rand() * 160, ry = rx * (0.4 + rand() * 0.4);
      wrap(rand() * S, rand() * S, () => blob(g, rx, ry, "rgba(110,160,205,0.2)"));
    }
    g.lineCap = "round";
    for (let i = 0; i < 20; i++) {
      const len = 120 + rand() * 260, ang = -0.35 + (rand() - 0.5) * 0.3, lw = 1.5 + rand() * 4;
      wrap(rand() * S, rand() * S, () => {
        g.rotate(ang);
        g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = lw;
        g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke();
      });
    }
    for (let i = 0; i < 7; i++) {
      // A crack is a jagged random walk with a branch or two.
      const lines = [];
      const walk = (x, y, ang, n) => {
        const line = [[x, y]];
        for (let k = 0; k < n; k++) {
          ang += (rand() - 0.5) * 1.1;
          x += Math.cos(ang) * (14 + rand() * 26); y += Math.sin(ang) * (14 + rand() * 26);
          line.push([x, y]);
          if (rand() < 0.15) walk(x, y, ang + (rand() < 0.5 ? 1 : -1) * (0.6 + rand() * 0.6), 2 + (rand() * 3 | 0));
        }
        lines.push(line);
      };
      walk(0, 0, rand() * Math.PI * 2, 5 + (rand() * 6 | 0));
      wrap(rand() * S, rand() * S, () => {
        for (const [col, lw, off] of [["rgba(80,130,180,0.45)", 1.6, 0], ["rgba(255,255,255,0.8)", 1, 1.5]]) {
          g.strokeStyle = col; g.lineWidth = lw;
          for (const line of lines) {
            g.beginPath();
            line.forEach(([x, y], k) => (k ? g.lineTo(x + off, y + off) : g.moveTo(x + off, y + off)));
            g.stroke();
          }
        }
      });
    }
    for (let i = 0; i < 60; i++) {
      const r = 1.2 + rand() * 3;
      wrap(rand() * S, rand() * S, () => {
        g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 1;
        g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke();
      });
    }
  });
}

// Per-trail geometry that never changes: smooth curve, distances, edge poles,
// ski tracks, and (for ferries) ice floes and buoys along the channel.
function prepareTrail(t, rand) {
  t.pts = smoothLine(t.points);
  t.cum = [0];
  for (let i = 1; i < t.pts.length; i++) {
    t.cum.push(t.cum[i - 1] + Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]));
  }
  t.len = t.cum[t.cum.length - 1];
  t.path = new Path2D();
  t.pts.forEach(([x, y], i) => (i ? t.path.lineTo(x, y) : t.path.moveTo(x, y)));
  const xs = t.pts.map(p => p[0]), ys = t.pts.map(p => p[1]), pad = t.width + 200;
  t.box = { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad };
  const half = t.width / 2;
  const at = (s, off) => {
    const p = pointAt(t, s);
    return { x: p.x - Math.sin(p.a) * off, y: p.y + Math.cos(p.a) * off, a: p.a };
  };

  // Trail sign at the midpoint, on whichever side is more "up" on screen.
  const mid = pointAt(t, t.len / 2);
  const side = Math.cos(mid.a) > 0 ? -1 : 1;
  t.sign = at(t.len / 2, side * (half + 60));

  if (t.level === "ferry") {
    t.floes = [];
    for (let s = 0; s < t.len; s += 34 + rand() * 30) {
      for (const sd of [-1, 1]) {
        const c = at(s, sd * (half + 2 + rand() * 26)), r = 10 + rand() * 20, n = 5 + (rand() * 3 | 0);
        const poly = [];
        for (let k = 0; k < n; k++) {
          const ang = (k / n) * Math.PI * 2 + rand() * 0.6, rr = r * (0.6 + rand() * 0.5);
          poly.push([c.x + Math.cos(ang) * rr, c.y + Math.sin(ang) * rr]);
        }
        t.floes.push(poly);
      }
    }
    t.buoys = [];
    for (let s = 300, i = 0; s < t.len - 200; s += 650, i++) {
      const sd = i % 2 ? 1 : -1;
      t.buoys.push({ ...at(s, sd * (half - 8)), red: sd > 0 });
    }
    t.phase = rand() * t.len * 2;
  } else {
    t.poles = [];
    for (let s = 200; s < t.len - 100; s += 420) {
      t.poles.push(at(s, -(half + 22)), at(s, half + 22));
    }
    // Two pairs of carved ski tracks snaking down the run.
    t.tracks = new Path2D();
    for (const [phase, base] of [[0, -half * 0.25], [2.2, half * 0.3]]) {
      for (const gap of [-6, 6]) {
        for (let s = 0; s <= t.len; s += 25) {
          const p = at(s, base + Math.sin(s / 170 + phase) * half * 0.3 + gap);
          s ? t.tracks.lineTo(p.x, p.y) : t.tracks.moveTo(p.x, p.y);
        }
      }
    }
  }
}

// Scenery on the land: drifts, snowy shrubs, rocks, pines (thick in the parks)
// and the odd snowman. Purely decorative for now: nothing collides with it.
function scatterScenery() {
  const rand = mulberry(42);
  const CELL = 380;
  const clear = [map.start, ...map.boroughs.map(b => b.goal)];
  const nearTrail = (x, y) => map.trails.some(t => {
    const b = t.box;
    if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) return false;
    for (let i = 0; i < t.pts.length - 1; i++) {
      if (distToSegment(x, y, t.pts[i], t.pts[i + 1]) < t.width / 2 + 120) return true;
    }
    return false;
  });
  const ok = (x, y, poly) => pointInPoly(x, y, poly) && !nearTrail(x, y) &&
    !clear.some(s => Math.hypot(x - s.x, y - s.y) < s.r + 220) &&
    !map.airports.some(a => pointInPoly(x, y, a.poly));
  scenery = [];
  for (const b of map.boroughs) {
    for (const poly of b.polys) {
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      for (let gy = Math.min(...ys); gy < Math.max(...ys); gy += CELL) {
        for (let gx = Math.min(...xs); gx < Math.max(...xs); gx += CELL) {
          const x = gx + rand() * CELL, y = gy + rand() * CELL;
          const r = rand(), s = 0.7 + rand() * 0.6;
          if (!ok(x, y, poly)) continue;
          const inPark = map.parks.some(p => pointInPoly(x, y, p.poly));
          if (inPark) {
            // Parks are little pine groves.
            for (let k = 0; k < 4; k++) {
              const px = x + (rand() - 0.5) * CELL, py = y + (rand() - 0.5) * CELL;
              if (ok(px, py, poly)) scenery.push({ type: "pine", x: px, y: py, s: 0.8 + rand() * 0.7 });
            }
            continue;
          }
          const type = r < 0.32 ? "drift" : r < 0.52 ? "mound" : r < 0.72 ? "shrub" :
                       r < 0.86 ? "rock" : r < 0.985 ? "pine" : "snowman";
          scenery.push({ type, x, y, s, flip: rand() < 0.5 });
        }
      }
    }
  }
  scenery.sort((a, b) => a.y - b.y);
}

function toPath(poly) {
  const p = new Path2D();
  poly.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}

function setup(data) {
  map = data;
  WORLD_W = map.width;
  WORLD_H = map.height;
  for (const b of map.boroughs) b.paths = b.polys.map(toPath);
  for (const a of [...map.parks, ...map.airports]) a.path = toPath(a.poly);
  makeTextures();
  const trailRand = mulberry(9);
  for (const t of map.trails) prepareTrail(t, trailRand);
  scatterScenery();

  // Dense forest ringing the edge of the world (jittered grid, no gaps).
  // It's a wall: update() keeps the player inside FOREST_BAND.
  const STEP = 70;
  trees = [];
  for (let gy = 0; gy < WORLD_H; gy += STEP) {
    for (let gx = 0; gx < WORLD_W; gx += STEP) {
      const x = gx + Math.random() * STEP, y = gy + Math.random() * STEP;
      const inBand = x < FOREST_BAND || x > WORLD_W - FOREST_BAND ||
                     y < FOREST_BAND || y > WORLD_H - FOREST_BAND;
      if (inBand) trees.push({ x, y, size: 20 + Math.random() * 16 });
    }
  }
  trees.sort((a, b) => a.y - b.y);

  player.x = map.start.x;
  player.y = map.start.y;

  debugPoints = [map.start, ...map.boroughs.map(b => b.goal)]
    .map(s => ({ name: s.name, x: s.x, y: s.y + s.r + 150 }));

  // Cartoon landmark sprites for the goals and the start/finish.
  for (const spot of [map.start, ...map.boroughs.map(b => b.goal)]) {
    if (!spot.icon) continue;
    spot.img = new Image();
    spot.img.src = `assets/landmarks/${spot.icon}.svg`;
  }
  // Food sprites: the map's fixed food spots name theirs. The rest of
  // FOOD_ICONS (bagel, pretzel, black-and-white cookie) are for random food.
  for (const it of map.items) {
    if (!it.icon) continue;
    it.img = new Image();
    it.img.src = `assets/food/${it.icon}.svg`;
  }
  newRun();
}

// What the arrows point at: unvisited goals, then the finish once all are done.
// The player touches a landmark when its circle overlaps the sprite's square.
function touchesSprite(s) {
  const dx = Math.max(0, Math.abs(player.x - s.x) - s.r);
  const dy = Math.max(0, Math.abs(player.y - s.y) - s.r);
  return Math.hypot(dx, dy) < player.r;
}

function targets() {
  const out = map.boroughs.filter(b => !visited.has(b.id))
    .map(b => ({ name: b.goal.name, x: b.goal.x, y: b.goal.y, color: "#e0a800" }));
  if (!out.length && !won) out.push({ name: map.start.name, x: map.start.x, y: map.start.y, color: "#e0533d" });
  // The nearest stranded person, and the yeti once it's awake.
  const dist = p => Math.hypot(p.x - player.x, p.y - player.y);
  const help = people.reduce((a, b) => (!a || dist(b) < dist(a) ? b : a), null);
  if (help) out.push({ name: "HELP", x: help.x, y: help.y, color: "#d33" });
  if (yeti) out.push({ name: "YETI", x: yeti.x, y: yeti.y, color: "#8a4fd9" });
  return out;
}

// ---------- update ----------

function update(dt) {
  clock += dt;
  updateHudEffects(dt);
  for (const s of skids) s.t -= dt;
  skids = skids.filter(s => s.t > 0);
  for (const s of spray) { s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  spray = spray.filter(s => s.t > 0);
  for (const p of popups) { p.t -= dt; p.y -= 40 * dt; }
  popups = popups.filter(p => p.t > 0);
  for (const o of obstacles) if (o.flyT != null) o.flyT += dt;
  obstacles = obstacles.filter(o => !(o.flyT > 1));
  camShake = Math.max(0, camShake - dt);
  if (state !== "play") {
    // Run over: the sled coasts to a stop.
    player.vx *= 0.95; player.vy *= 0.95;
    player.x += player.vx * dt; player.y += player.vy * dt;
    camera.x = Math.max(0, Math.min(WORLD_W - canvas.width, player.x - canvas.width / 2));
    camera.y = Math.max(0, Math.min(WORLD_H - canvas.height, player.y - canvas.height / 2));
    return;
  }
  runTime += dt;
  invuln = Math.max(0, invuln - dt);
  airLeft = Math.max(0, airLeft - dt);
  boostLeft = Math.max(0, boostLeft - dt);
  // Trails are groomed: they grip even where they cross the ice, and they're faster.
  onTrail = trailAt(player.x, player.y);
  // North is uphill: slower and thirstier. South is downhill.
  const slope = Math.sin(player.angle);
  const topSpeed = (boostLeft > 0 ? BOOST_SPEED : MAX_SPEED) + (onTrail ? TRAIL_SPEED : 0) + SLOPE_SPEED * slope;
  const onPatch = airLeft <= 0 && patches.some(p => ((player.x - p.x) / p.rx) ** 2 + ((player.y - p.y) / p.ry) ** 2 < 1);
  const onIce = (!onTrail && !boroughAt(player.x, player.y)) || onPatch;
  // Hold Down to drift: slide sideways and steer sharper (from the v0.2.0 drift commit).
  const drifting = held("arrowdown", "s") && player.speed > DRIFT_MIN_SPEED;
  const turn = TURN * (onIce ? ICE_TURN : 1) * (drifting ? DRIFT_TURN : 1);
  if (held("arrowleft", "a")) player.angle -= turn * dt;
  if (held("arrowright", "d")) player.angle += turn * dt;
  if (held("arrowup", "w")) player.speed += ACCEL * dt;
  else player.speed -= (drifting ? DRIFT_DRAG : onIce ? ICE_FRICTION : FRICTION) * dt;
  if (drifting) {
    driftTime += dt;
    const nx = -Math.sin(player.angle), ny = Math.cos(player.angle);
    for (const side of [-1, 1]) skids.push({ x: player.x + nx * side * 12, y: player.y + ny * side * 12, t: 2.5 });
    // Snow kicked out sideways.
    if (Math.random() < dt * 30) {
      const side = Math.random() < 0.5 ? -1 : 1;
      spray.push({ x: player.x, y: player.y, vx: nx * side * rnd(60, 140) - player.vx * 0.2,
                   vy: ny * side * rnd(60, 140) - player.vy * 0.2, t: rnd(0.3, 0.6) });
    }
  } else if (driftTime > 0) {
    if (driftTime >= DRIFT_KICK_TIME && DRIFT_KICK > 0) {
      player.speed += DRIFT_KICK;
      popup("Drift boost!", player.x, player.y - 70, "#1e6fd9");
    }
    driftTime = 0;
  }
  if (player.speed > topSpeed) player.speed = Math.max(topSpeed, player.speed - BRAKE * dt);
  player.speed = Math.max(0, player.speed);

  // Velocity drifts toward the heading: fast on snow, slowly on ice.
  const k = Math.min(1, (drifting ? Math.min(DRIFT_GRIP, onIce ? ICE_GRIP : LAND_GRIP) : onIce ? ICE_GRIP : LAND_GRIP) * dt);
  player.vx += (Math.cos(player.angle) * player.speed - player.vx) * k;
  player.vy += (Math.sin(player.angle) * player.speed - player.vy) * k;
  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Forest wall: bounce off and lose most of your speed.
  const lo = FOREST_BAND + player.r, hiX = WORLD_W - lo, hiY = WORLD_H - lo;
  let hit = false;
  if (player.x < lo) { player.x = lo; player.vx = Math.abs(player.vx); hit = true; }
  if (player.x > hiX) { player.x = hiX; player.vx = -Math.abs(player.vx); hit = true; }
  if (player.y < lo) { player.y = lo; player.vy = Math.abs(player.vy); hit = true; }
  if (player.y > hiY) { player.y = hiY; player.vy = -Math.abs(player.vy); hit = true; }
  if (hit) {
    player.vx *= BOUNCE;
    player.vy *= BOUNCE;
    player.speed = Math.hypot(player.vx, player.vy);
    if (player.speed > 1) player.angle = Math.atan2(player.vy, player.vx);
  }

  // Fuel burns all the time, more at speed and going uphill.
  const hill = slope < 0 ? 1 - slope * UPHILL_DRAIN : 1 - slope * DOWNHILL_SAVE;
  fuel -= (IDLE_DRAIN + DRIVE_DRAIN * Math.min(1, player.speed / MAX_SPEED) * hill) * dt;

  for (const it of pickups) {
    if (it.eaten) continue;
    const reach = it.type === "food" ? FOOD_REACH : 36;
    if (Math.hypot(player.x - it.x, player.y - it.y) > player.r + reach) continue;
    if (it.type === "food") eat(it);
    else { it.eaten = true; popup(`+${addFuel(CAN_FUEL)} fuel`, it.x, it.y - 60); }
  }

  for (let i = 0; i < people.length; i++) {
    const p = people[i], d = Math.hypot(p.x - player.x, p.y - player.y);
    if (d < p.r + player.r) {
      rescued += 1;
      addFuel(RESCUE_FUEL);
      popup(`Saved! +${RESCUE_FUEL} fuel`, p.x, p.y - 80);
      people[i] = spawnPerson();
    } else if (d > PERSON_LOST) people[i] = spawnPerson();
  }

  if (airLeft <= 0) {
    for (const o of obstacles) {
      if (o.flyT == null && Math.hypot(player.x - o.x, player.y - o.y) < o.r + player.r) { crash(o); break; }
    }
  }
  for (const r of ramps) {
    r.cool = Math.max(0, r.cool - dt);
    if (r.cool <= 0 && airLeft <= 0 && player.speed > 150 && Math.hypot(player.x - r.x, player.y - r.y) < r.r + player.r) {
      r.cool = 2; airLeft = AIR_TIME; player.speed += RAMP_KICK; boostLeft = Math.max(boostLeft, AIR_TIME);
      popup("AIR!", player.x, player.y - 70, "#1e6fd9");
    }
  }
  updateYeti(dt);
  if (fuel <= 0) { fuel = 0; endRun("lost", "fuel"); }

  for (const b of map.boroughs) {
    if (!visited.has(b.id) && touchesSprite(b.goal)) {
      visited.add(b.id);
      visitedAt[b.id] = clock;
      const left = map.boroughs.length - visited.size;
      toast = { title: `${b.name} visited!`, t: clock,
                sub: left ? `${b.goal.name} ✓  ·  ${left} to go` : `All five! Head back to ${map.start.name}` };
    }
  }
  if (!won && visited.size === map.boroughs.length && touchesSprite(map.start)) { won = true; endRun("won"); }

  const sh = camShake > 0 ? camShake * 40 : 0;
  camera.x = Math.max(0, Math.min(WORLD_W - canvas.width, player.x - canvas.width / 2)) + (Math.random() - 0.5) * sh;
  camera.y = Math.max(0, Math.min(WORLD_H - canvas.height, player.y - canvas.height / 2)) + (Math.random() - 0.5) * sh;
}

// ---------- draw ----------

const ICE = "#cfe5f3";
const TRAIL_COLORS = { green: "#2e9e4f", blue: "#1e6fd9", black: "#222", ferry: "#0f9bb5" };

const TRAIL_SNOW = "#fbfdff"; // groomed runs: the brightest white on the map
const LAND_SNOW = "#eef4fa";  // ungroomed snow, a touch bluer so runs stand out
const SHADOW = "rgba(70,105,145,0.22)";

function shadowEllipse(x, y, rx, ry) {
  ctx.fillStyle = SHADOW;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

// Snow-laden pine, base at (x, y), s ~ height / 1.4.
function snowyPine(x, y, s) {
  shadowEllipse(x + s * 0.15, y + s * 0.12, s * 0.7, s * 0.2);
  ctx.fillStyle = "#6b4a2b";
  ctx.fillRect(x - s * 0.1, y - s * 0.15, s * 0.2, s * 0.3);
  for (let k = 0; k < 3; k++) {
    const top = y - s * (0.7 + k * 0.35), bot = y - s * (0.05 + k * 0.33), w = s * (0.75 - k * 0.18);
    ctx.fillStyle = k % 2 ? "#2a6a47" : "#2f7d4a";
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + w, bot); ctx.lineTo(x - w, bot); ctx.closePath(); ctx.fill();
    // Snow sitting on the boughs: a wavy white band along the bottom of each tier.
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(x - w, bot);
    ctx.lineTo(x - w * 0.55, bot - s * 0.14);
    ctx.quadraticCurveTo(x - w * 0.3, bot - s * 0.04, x, bot - s * 0.16);
    ctx.quadraticCurveTo(x + w * 0.3, bot - s * 0.04, x + w * 0.55, bot - s * 0.14);
    ctx.lineTo(x + w, bot);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.moveTo(x, y - s * 1.42); ctx.lineTo(x + s * 0.16, y - s * 1.12); ctx.lineTo(x - s * 0.16, y - s * 1.12);
  ctx.closePath(); ctx.fill();
}

function drawTree(t) {
  const x = t.x - camera.x, y = t.y - camera.y, s = t.size;
  if (x < -s || x > canvas.width + s || y < -s * 2 || y > canvas.height + s) return;
  snowyPine(x, y + s * 0.4, s);
}

function drawProp(d) {
  const { x, y } = d, s = d.s * 40;
  switch (d.type) {
    case "drift": {
      // A wind-blown drift: long soft hump with a blue lee shadow.
      ctx.fillStyle = "rgba(140,175,215,0.35)";
      ctx.beginPath(); ctx.ellipse(x + s * 0.2, y + s * 0.15, s * 2.2, s * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.ellipse(x, y, s * 2.1, s * 0.38, 0, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = "rgba(150,180,215,0.6)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, y, s * 2.1, s * 0.38, 0, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
      break;
    }
    case "mound": {
      // A buried car/bench: just a rounded snow lump with something poking out.
      shadowEllipse(x + s * 0.2, y + s * 0.1, s * 1.1, s * 0.3);
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.55, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(140,170,210,0.7)"; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = "#7a5a3a"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x + s * 0.3, y - s * 0.45); ctx.lineTo(x + s * 0.45, y - s * 0.85);
      ctx.moveTo(x + s * 0.4, y - s * 0.7); ctx.lineTo(x + s * 0.6, y - s * 0.78); ctx.stroke();
      break;
    }
    case "shrub": {
      shadowEllipse(x + s * 0.2, y + s * 0.05, s * 0.9, s * 0.25);
      ctx.fillStyle = "#3f7356";
      for (const [ox, oy, r] of [[-0.4, -0.3, 0.42], [0.35, -0.3, 0.4], [0, -0.55, 0.45]]) {
        ctx.beginPath(); ctx.arc(x + ox * s, y + oy * s, r * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "#fff";
      for (const [ox, oy, r] of [[-0.45, -0.55, 0.28], [0.3, -0.55, 0.26], [-0.05, -0.85, 0.3]]) {
        ctx.beginPath(); ctx.arc(x + ox * s, y + oy * s, r * s, Math.PI, 0); ctx.fill();
      }
      break;
    }
    case "rock": {
      const f = d.flip ? -1 : 1;
      shadowEllipse(x + s * 0.2, y + s * 0.05, s * 0.85, s * 0.22);
      ctx.fillStyle = "#7f8b98";
      ctx.beginPath();
      ctx.moveTo(x - 0.8 * s * f, y); ctx.lineTo(x - 0.55 * s * f, y - 0.6 * s); ctx.lineTo(x + 0.1 * s * f, y - 0.8 * s);
      ctx.lineTo(x + 0.75 * s * f, y - 0.35 * s); ctx.lineTo(x + 0.8 * s * f, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(x - 0.62 * s * f, y - 0.45 * s); ctx.lineTo(x - 0.55 * s * f, y - 0.6 * s); ctx.lineTo(x + 0.1 * s * f, y - 0.8 * s);
      ctx.lineTo(x + 0.68 * s * f, y - 0.4 * s);
      ctx.quadraticCurveTo(x + 0.1 * s * f, y - 0.5 * s, x - 0.62 * s * f, y - 0.45 * s); ctx.fill();
      break;
    }
    case "pine": snowyPine(x, y, s * 1.1); break;
    case "snowman": {
      shadowEllipse(x + s * 0.2, y + s * 0.05, s * 0.6, s * 0.18);
      ctx.strokeStyle = "rgba(120,150,190,0.8)"; ctx.lineWidth = 2;
      for (const [oy, r] of [[-0.38, 0.4], [-0.95, 0.3], [-1.35, 0.22]]) {
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(x, y + oy * s, r * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = "#222";
      for (const dx of [-0.08, 0.08]) { ctx.beginPath(); ctx.arc(x + dx * s, y - 1.4 * s, 2.5, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#f08a24";
      ctx.beginPath(); ctx.moveTo(x, y - 1.33 * s); ctx.lineTo(x + 0.3 * s, y - 1.3 * s); ctx.lineTo(x, y - 1.27 * s); ctx.fill();
      ctx.fillStyle = "#d63c3c"; ctx.fillRect(x - 0.24 * s, y - 1.18 * s, 0.48 * s, 0.08 * s);
      ctx.strokeStyle = "#6b4a2b"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 0.28 * s, y - 0.95 * s); ctx.lineTo(x - 0.7 * s, y - 1.2 * s);
      ctx.moveTo(x + 0.28 * s, y - 0.95 * s); ctx.lineTo(x + 0.7 * s, y - 1.15 * s); ctx.stroke();
      break;
    }
  }
}

function inView(b) {
  return b.x1 > camera.x && b.x0 < camera.x + canvas.width && b.y1 > camera.y && b.y0 < camera.y + canvas.height;
}

// Difficulty symbol from real trail maps; ferries get a little boat.
function trailSymbol(x, y, r, level) {
  ctx.fillStyle = TRAIL_COLORS[level];
  ctx.beginPath();
  if (level === "green") ctx.arc(x, y, r, 0, Math.PI * 2);
  else if (level === "blue") ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
  else if (level === "black") { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r, y); }
  else {
    ctx.moveTo(x - r * 1.2, y); ctx.lineTo(x + r * 1.2, y); ctx.lineTo(x + r * 0.8, y + r * 0.7); ctx.lineTo(x - r * 0.8, y + r * 0.7);
    ctx.rect(x - r * 0.5, y - r * 0.6, r, r * 0.6);
    ctx.rect(x + r * 0.1, y - r * 1.1, r * 0.3, r * 0.5);
  }
  ctx.closePath();
  ctx.fill();
}

// Trail-map sign: post, white plate, difficulty symbol, name.
function drawSign(t) {
  const { x, y } = t.sign;
  ctx.font = "bold 46px system-ui, sans-serif";
  const w = ctx.measureText(t.name).width + 110, h = 76;
  shadowEllipse(x + 12, y + 4, 30, 9);
  ctx.fillStyle = "#6b4a2b";
  ctx.fillRect(x - 6, y - 40, 12, 44);
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 40 - h, w, h, 14);
  ctx.fillStyle = "#fff"; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke();
  // Snow on top of the sign.
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.roundRect(x - w / 2 - 4, y - 48 - h, w + 8, 14, 7); ctx.fill();
  ctx.strokeStyle = "rgba(140,170,210,0.8)"; ctx.lineWidth = 2; ctx.stroke();
  trailSymbol(x - w / 2 + 44, y - 40 - h / 2, 20, t.level);
  ctx.fillStyle = INK;
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(t.name, x - w / 2 + 80, y - 40 - h / 2 + 2);
  ctx.textAlign = "center";
}

// Ski runs: raised groomed snow with a difficulty-colored edge, corduroy,
// carved ski tracks and marker poles down both sides.
function drawRuns(runs) {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.save(); ctx.translate(0, 14);
  ctx.strokeStyle = SHADOW;
  for (const t of runs) { ctx.lineWidth = t.width + 64; ctx.stroke(t.path); }
  ctx.restore();
  ctx.strokeStyle = "#e3edf7";
  for (const t of runs) { ctx.lineWidth = t.width + 56; ctx.stroke(t.path); }
  for (const t of runs) { ctx.strokeStyle = TRAIL_COLORS[t.level]; ctx.lineWidth = t.width + 18; ctx.stroke(t.path); }
  ctx.strokeStyle = TRAIL_SNOW;
  for (const t of runs) { ctx.lineWidth = t.width; ctx.stroke(t.path); }
  // Groomer corduroy: a wide dashed stroke draws thin stripes across the run.
  ctx.lineCap = "butt";
  ctx.setLineDash([4, 12]);
  ctx.strokeStyle = "rgba(160,188,218,0.4)";
  for (const t of runs) { ctx.lineWidth = t.width * 0.86; ctx.stroke(t.path); }
  ctx.setLineDash([]);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(120,155,200,0.55)"; ctx.lineWidth = 3;
  for (const t of runs) ctx.stroke(t.tracks);
  for (const t of runs) {
    for (const p of t.poles) {
      shadowEllipse(p.x + 6, p.y + 2, 9, 4);
      ctx.fillStyle = TRAIL_COLORS[t.level];
      ctx.fillRect(p.x - 4, p.y - 36, 8, 36);
      ctx.fillStyle = "#f28c28";
      ctx.fillRect(p.x - 4, p.y - 36, 8, 9);
    }
  }
}

// Ferry lanes: an open-water channel broken through the ice, lined with floes and
// buoys, with wake chevrons flowing along it and a ferry shuttling end to end.
function drawFerries(lanes) {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.save(); ctx.translate(0, 10);
  ctx.strokeStyle = SHADOW;
  for (const t of lanes) { ctx.lineWidth = t.width + 76; ctx.stroke(t.path); }
  ctx.restore();
  ctx.strokeStyle = "#f4f9fd";
  for (const t of lanes) { ctx.lineWidth = t.width + 60; ctx.stroke(t.path); }
  ctx.strokeStyle = "#1d6b94";
  for (const t of lanes) { ctx.lineWidth = t.width + 6; ctx.stroke(t.path); }
  ctx.strokeStyle = "#2f8fbd";
  for (const t of lanes) { ctx.lineWidth = t.width - 26; ctx.stroke(t.path); }
  // Ripples drifting along the channel.
  ctx.setLineDash([26, 80]);
  ctx.lineDashOffset = -clock * 30;
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  for (const t of lanes) { ctx.lineWidth = t.width * 0.5; ctx.stroke(t.path); }
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  // Broken ice along both banks.
  ctx.fillStyle = "#fbfdff"; ctx.strokeStyle = "rgba(110,155,195,0.7)"; ctx.lineWidth = 2;
  for (const t of lanes) {
    for (const poly of t.floes) {
      ctx.beginPath();
      poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  for (const t of lanes) {
    // Wake chevrons pointing the way across.
    ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = 6;
    for (let s = (clock * 120) % 240; s < t.len; s += 240) {
      const p = pointAt(t, s);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
      ctx.beginPath(); ctx.moveTo(-16, -t.width * 0.22); ctx.lineTo(10, 0); ctx.lineTo(-16, t.width * 0.22); ctx.stroke();
      ctx.restore();
    }
    t.buoys.forEach((b, i) => {
      const bob = Math.sin(clock * 3 + i * 1.7) * 3;
      shadowEllipse(b.x + 5, b.y + 6, 15, 5);
      ctx.fillStyle = b.red ? "#e0533d" : "#2e9e4f";
      ctx.beginPath(); ctx.arc(b.x, b.y + bob, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 14, b.y + bob - 3, 28, 6);
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(b.x, b.y + bob, 14, 0, Math.PI * 2); ctx.stroke();
    });
  }
}

// Wooden docks at both ends of each ferry lane, and the ferries, drawn over the shore.
function drawDocks(lanes) {
  for (const t of lanes) {
    for (const s of [0, t.len]) {
      const p = pointAt(t, s), dir = s ? 1 : -1;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
      ctx.fillStyle = "#8a5a2b"; ctx.fillRect(dir > 0 ? -40 : -80, -70, 120, 140);
      ctx.strokeStyle = "#c9a27a"; ctx.lineWidth = 4;
      for (let k = -55; k <= 55; k += 22) {
        ctx.beginPath(); ctx.moveTo(dir > 0 ? -40 : -80, k); ctx.lineTo(dir > 0 ? 80 : 40, k); ctx.stroke();
      }
      ctx.fillStyle = "#fff"; ctx.fillRect(dir > 0 ? -40 : -80, -74, 120, 12);
      ctx.restore();
    }
  }
  for (const t of lanes) drawFerryBoat(t);
}

// A little orange ferry, back and forth with a short stop at each dock.
function drawFerryBoat(t) {
  const SPEED = 260, DWELL = 2;
  const leg = t.len / SPEED + DWELL;
  const u = ((clock + t.phase / SPEED) % (2 * leg));
  const back = u >= leg, v = Math.min(1, (back ? u - leg : u) / (leg - DWELL));
  const p = pointAt(t, back ? t.len * (1 - v) : t.len * v);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a + (back ? Math.PI : 0));
  if (v < 1) {
    ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-50, -24); ctx.lineTo(-140, -46); ctx.moveTo(-50, 24); ctx.lineTo(-140, 46); ctx.stroke();
  }
  ctx.fillStyle = SHADOW;
  ctx.beginPath(); ctx.ellipse(6, 10, 80, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-70, -26); ctx.lineTo(40, -26); ctx.quadraticCurveTo(80, -22, 86, 0);
  ctx.quadraticCurveTo(80, 22, 40, 26); ctx.lineTo(-70, 26); ctx.closePath();
  ctx.fillStyle = "#f28c28"; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.roundRect(-48, -16, 76, 32, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#3d5a73";
  for (let k = -40; k < 20; k += 14) ctx.fillRect(k, -9, 8, 18);
  ctx.fillStyle = INK; ctx.fillRect(-60, -6, 10, 12);
  ctx.restore();
}

function drawScenery() {
  const top = camera.y - 20, bottom = camera.y + canvas.height + 100;
  const left = camera.x - 120, right = camera.x + canvas.width + 120;
  let lo = 0, hi = scenery.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (scenery[m].y < top) lo = m + 1; else hi = m; }
  for (let i = lo; i < scenery.length && scenery[i].y < bottom; i++) {
    const d = scenery[i];
    if (d.x > left && d.x < right) drawProp(d);
  }
}

// Light snowfall in screen space; flakes drift a little against the camera for depth.
const flakes = Array.from({ length: 150 }, () => ({
  x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, v: 25 + Math.random() * 45, d: 0.2 + Math.random() * 0.8,
}));
const wrapMod = (a, n) => ((a % n) + n) % n;
function drawSnowfall() {
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "rgba(110,145,190,0.35)";
  ctx.lineWidth = 1;
  for (const f of flakes) {
    const x = wrapMod(f.x * W + Math.sin(clock * 0.8 + f.y * 12) * 20 - camera.x * f.d * 0.4, W);
    const y = wrapMod(f.y * H + clock * f.v - camera.y * f.d * 0.4, H);
    ctx.beginPath(); ctx.arc(x, y, f.r * f.d + 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function ring(x, y, r, fill, stroke) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 6; ctx.stroke(); }
}

// Landmark sprites are centered on their spot and are 2r across.
const spriteTop = s => s.y - s.r;

function drawSpot(s, done) {
  const size = s.r * 2;
  if (s.img && s.img.complete && s.img.naturalWidth) {
    ctx.drawImage(s.img, s.x - s.r, s.y - s.r, size, size);
  }
  if (done) {
    // Green check badge on visited landmarks.
    const bx = s.x + s.r - 20, by = s.y - s.r + 20;
    ring(bx, by, 36, "#3a9d5d", "#fff");
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(bx - 16, by); ctx.lineTo(bx - 4, by + 12); ctx.lineTo(bx + 18, by - 12);
    ctx.stroke();
  }
}

// Static map layers, drawn in world coordinates.
function drawGround() {
  const near = (x, y, m) => x > camera.x - m && x < camera.x + canvas.width + m && y > camera.y - m && y < camera.y + canvas.height + m;
  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  // Ice everywhere off the runs, with faint streaks so you can feel the slide.
  // The textures are anchored to the world, so they slide past as you move.
  ctx.fillStyle = ICE_TEX;
  ctx.fillRect(camera.x, camera.y, canvas.width, canvas.height);
  // Forest floor under the edge trees: snow with a green tinge.
  for (const fill of [SNOW_TEX, "rgba(110,160,125,0.22)"]) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, WORLD_W, FOREST_BAND);
    ctx.fillRect(0, WORLD_H - FOREST_BAND, WORLD_W, FOREST_BAND);
    ctx.fillRect(0, 0, FOREST_BAND, WORLD_H);
    ctx.fillRect(WORLD_W - FOREST_BAND, 0, FOREST_BAND, WORLD_H);
  }

  // Ferry channels are cut into the ice, so they go under the land's snowbanks.
  const view = t => inView(t.box);
  const lanes = map.trails.filter(t => t.level === "ferry" && view(t));
  drawFerries(lanes);

  // Land: a snowbank rim casting a shadow onto the ice, then textured snow.
  ctx.lineJoin = "round";
  ctx.save(); ctx.translate(0, 18);
  ctx.strokeStyle = SHADOW; ctx.lineWidth = 50;
  for (const b of map.boroughs) for (const p of b.paths) ctx.stroke(p);
  ctx.restore();
  ctx.strokeStyle = "#f7fbff"; ctx.lineWidth = 34;
  for (const b of map.boroughs) for (const p of b.paths) ctx.stroke(p);
  ctx.fillStyle = SNOW_TEX;
  for (const b of map.boroughs) for (const p of b.paths) ctx.fill(p);
  for (const p of map.parks) {
    ctx.fillStyle = "rgba(120,180,140,0.2)"; ctx.fill(p.path);
    ctx.strokeStyle = "rgba(90,150,110,0.45)"; ctx.lineWidth = 5;
    ctx.setLineDash([18, 14]); ctx.stroke(p.path); ctx.setLineDash([]);
  }
  // Airports: plowed tarmac with snow-blown edges.
  for (const a of map.airports) {
    ctx.fillStyle = "#cfd4da"; ctx.fill(a.path);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 24; ctx.stroke(a.path);
  }

  drawDocks(lanes);
  drawRuns(map.trails.filter(t => t.level !== "ferry" && view(t)));
  for (const p of patches) if (near(p.x, p.y, p.rx)) drawIcePatch(p, ICE_TEX);
  drawScenery();
  for (const r of ramps) if (near(r.x, r.y, 100)) drawRamp(r);

  for (const br of map.bridges) {
    ctx.beginPath();
    br.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineCap = "round";
    ctx.strokeStyle = "#8a5a2b"; ctx.lineWidth = 60; ctx.stroke();
    ctx.strokeStyle = "#c9a27a"; ctx.lineWidth = 36; ctx.stroke();
  }

  // Borough borders above trails, airports and bridges so nothing hides them.
  ctx.strokeStyle = "#9db6cc";
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  for (const b of map.boroughs) for (const p of b.paths) ctx.stroke(p);

  // A trail-map sign at each trail's midpoint.
  for (const t of map.trails) if (inView(t.box)) drawSign(t);


  // Fixed pickups. Food is a cartoon sprite that bobs over a soft shadow; drive
  // into it to eat it and refill your fuel. Fuel cans are still a plain "F" marker.
  for (const it of pickups) {
    if (it.eaten || !near(it.x, it.y, 120)) continue;
    if (it.type === "fuel") { drawFuelCan(it.x, it.y, 70, clock); continue; }
    if (it.img && it.img.complete && it.img.naturalWidth) {
      const size = FOOD_SIZE, bob = Math.sin(clock * 3 + it.x * 0.01) * 8;
      ctx.fillStyle = "rgba(29,29,43,0.18)";
      ctx.beginPath();
      ctx.ellipse(it.x, it.y + size * 0.45, size * 0.38 - bob * 0.5, size * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(it.img, it.x - size / 2, it.y - size / 2 - 10 + bob, size, size);
      continue;
    }
    ring(it.x, it.y, 40, it.type === "fuel" ? "#3a9d5d" : "#e08a3d", "#fff");
    ctx.fillStyle = "#fff";
    ctx.font = "bold 36px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(it.type === "fuel" ? "F" : "+", it.x, it.y + 2);
  }

  // Goals and the start/finish: the cartoon landmark itself is the target.
  for (const b of map.boroughs) drawSpot(b.goal, visited.has(b.id));
  drawSpot(map.start, false);

  // Debug points: small magenta crosshairs where N drops you.
  ctx.strokeStyle = "#d63cc8"; ctx.lineWidth = 6;
  for (const p of DEBUG ? debugPoints : []) {
    ctx.beginPath();
    ctx.moveTo(p.x - 30, p.y); ctx.lineTo(p.x + 30, p.y);
    ctx.moveTo(p.x, p.y - 30); ctx.lineTo(p.x, p.y + 30);
    ctx.stroke();
  }

  // Labels.
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(60,70,80,0.35)";
  ctx.font = "bold 220px system-ui, sans-serif";
  for (const b of map.boroughs) ctx.fillText(b.name, b.label.x, b.label.y);
  ctx.fillStyle = "#333";
  ctx.font = "bold 44px system-ui, sans-serif";
  for (const b of map.boroughs) ctx.fillText(b.goal.name, b.goal.x, spriteTop(b.goal) - 30);
  ctx.fillText(`${map.start.name} (start/finish)`, map.start.x, spriteTop(map.start) - 30);
  ctx.font = "34px system-ui, sans-serif";
  ctx.fillStyle = "#555";
  for (const a of [...map.parks, ...map.airports]) {
    const cx = a.poly.reduce((s, p) => s + p[0], 0) / a.poly.length;
    const cy = a.poly.reduce((s, p) => s + p[1], 0) / a.poly.length;
    ctx.fillText(a.name, cx, cy);
  }
  ctx.restore();
  ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";
}

function drawPlayer() {
  const px = player.x - camera.x, py = player.y - camera.y;
  if (onTrail) ring(px, py, player.r + 7, null, TRAIL_COLORS[onTrail.level]);
  ring(px, py, player.r, "#e0533d");
  if (boostLeft > 0) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#f5a623";
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + Math.cos(player.angle) * player.r * 1.8,
             py + Math.sin(player.angle) * player.r * 1.8);
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 3;
  ctx.stroke();
}

// Arrows on the screen edge pointing at off-screen targets.
function drawArrows() {
  const inset = 34;
  const cx = canvas.width / 2, cy = canvas.height / 2;
  const hw = cx - inset, hh = cy - inset;
  for (const t of targets()) {
    const sx = t.x - camera.x, sy = t.y - camera.y;
    if (sx > 0 && sx < canvas.width && sy > 0 && sy < canvas.height) continue;
    const dx = sx - cx, dy = sy - cy;
    const k = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
    const ax = cx + dx * k, ay = cy + dy * k;
    const ang = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-12, -13);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.fillStyle = t.color;
    ctx.fill();
    ctx.strokeStyle = "#333";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const dist = Math.hypot(t.x - player.x, t.y - player.y);
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillStyle = "#222";
    ctx.textAlign = "center";
    // Nudge the label toward the screen center so it stays readable.
    ctx.fillText(`${t.name} ${Math.round(dist / 100)}`, ax - Math.cos(ang) * 34, ay - Math.sin(ang) * 30 + 4);
    ctx.textAlign = "start";
  }
}

// A small compass rose for the minimap's empty upper-left corner. North is up (and uphill).
function drawCompass(cx, cy, r) {
  ctx.save();
  // Face: white disc with an ink rim and tick marks every 45 degrees.
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.stroke();
  ctx.lineWidth = 1; ctx.strokeStyle = "#9aa3b5";
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, r0 = k % 2 ? r - 3 : r - 5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * (r - 1.5), cy + Math.sin(a) * (r - 1.5));
    ctx.stroke();
  }
  // Four-point star: north half red, the rest ink, each point split light/dark.
  const pt = (a, len, w, light, dark) => {
    const tx = cx + Math.cos(a) * len, ty = cy + Math.sin(a) * len;
    const lx = cx + Math.cos(a - Math.PI / 2) * w, ly = cy + Math.sin(a - Math.PI / 2) * w;
    const rx = cx + Math.cos(a + Math.PI / 2) * w, ry = cy + Math.sin(a + Math.PI / 2) * w;
    ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.lineTo(lx, ly); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.lineTo(rx, ry); ctx.closePath(); ctx.fill();
  };
  const len = r - 8;
  pt(0, len * 0.8, 3, "#c9cfdb", "#6b7385");                  // east
  pt(Math.PI, len * 0.8, 3, "#c9cfdb", "#6b7385");            // west
  pt(Math.PI / 2, len, 3.5, "#c9cfdb", "#3a3f55");            // south
  pt(-Math.PI / 2, len, 3.5, "#ff7a6b", "#d63c2e");           // north
  // Heading needle: a gold arrow that turns with the snowmobile.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(player.angle);
  ctx.beginPath();
  ctx.moveTo(r - 2, 0); ctx.lineTo(r - 9, -4.5); ctx.lineTo(r - 9, -1.5);
  ctx.lineTo(-5, -1.5); ctx.lineTo(-5, 1.5); ctx.lineTo(r - 9, 1.5); ctx.lineTo(r - 9, 4.5);
  ctx.closePath();
  ctx.fillStyle = "#ffc300"; ctx.fill();
  ctx.lineWidth = 1.2; ctx.lineJoin = "round"; ctx.strokeStyle = INK; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = INK; ctx.stroke();
  // Letters just outside the rim, outlined so they read on the map.
  ctx.font = "900 10px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  for (const [t, a] of [["N", -Math.PI / 2], ["E", 0], ["S", Math.PI / 2], ["W", Math.PI]]) {
    const x = cx + Math.cos(a) * (r + 7), y = cy + Math.sin(a) * (r + 7);
    ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.strokeText(t, x, y);
    ctx.fillStyle = t === "N" ? "#d63c2e" : INK; ctx.fillText(t, x, y);
  }
  ctx.restore();
}

function drawMinimap() {
  const mw = 200, mh = mw * WORLD_H / WORLD_W, pad = 10;
  const mx = canvas.width - mw - pad, my = pad;
  const s = mw / WORLD_W;

  ctx.fillStyle = "#6f9a7b"; // forest
  ctx.fillRect(mx, my, mw, mh);
  ctx.save();
  ctx.translate(mx, my);
  ctx.scale(s, s);
  ctx.fillStyle = ICE;
  ctx.fillRect(FOREST_BAND, FOREST_BAND, WORLD_W - 2 * FOREST_BAND, WORLD_H - 2 * FOREST_BAND);
  for (const b of map.boroughs) for (const p of b.paths) { ctx.fillStyle = TRAIL_SNOW; ctx.fill(p); }
  ctx.lineWidth = 1.5 / s;
  ctx.lineJoin = "round";
  for (const t of map.trails) { ctx.strokeStyle = TRAIL_COLORS[t.level]; ctx.stroke(t.path); }
  // Dot sizes in screen pixels, whatever the world size.
  for (const b of map.boroughs) {
    ring(b.goal.x, b.goal.y, 3.5 / s, visited.has(b.id) ? "#3a9d5d" : "#e0a800");
  }
  ring(map.start.x, map.start.y, 3 / s, "#e0533d");
  for (const p of people) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.2 / s, 0, Math.PI * 2); ctx.fillStyle = "#d33"; ctx.fill(); }
  if (yeti) { ctx.beginPath(); ctx.arc(yeti.x, yeti.y, 4 / s, 0, Math.PI * 2); ctx.fillStyle = "#8a4fd9"; ctx.fill(); }
  ctx.lineWidth = 1 / s;
  ctx.strokeStyle = "#1e6fd9";
  ctx.strokeRect(camera.x, camera.y, canvas.width, canvas.height);
  ctx.restore();
  ctx.strokeStyle = "#555";
  ctx.lineWidth = 1;
  ctx.strokeRect(mx, my, mw, mh);
  drawCompass(mx + 34, my + 34, 18);

  ctx.beginPath();
  ctx.arc(mx + player.x * s, my + player.y * s, 4, 0, Math.PI * 2);
  ctx.fillStyle = "#e0533d";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.stroke();
}

// ---------- HUD ----------
const INK = "#1d1d2b"; // same outline color as the landmark sprites

// A slanted segment (parallelogram) with its top-left corner at (x + sk, y).
function segPath(x, y, w = BAR.segW, h = BAR.segH, sk = BAR.skew) {
  ctx.beginPath();
  ctx.moveTo(x + sk, y);
  ctx.lineTo(x + w + sk, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

function fillSeg(x, y, low) {
  const g = ctx.createLinearGradient(0, y, 0, y + BAR.segH);
  if (low) { g.addColorStop(0, "#ff9a8a"); g.addColorStop(0.5, "#f0402e"); g.addColorStop(1, "#b0151a"); }
  else { g.addColorStop(0, "#fff38a"); g.addColorStop(0.5, "#ffc300"); g.addColorStop(1, "#ff7a00"); }
  segPath(x, y);
  ctx.fillStyle = g;
  ctx.fill();
  // Glossy strip along the top.
  segPath(x + BAR.skew * 0.7 + 1, y + 2, BAR.segW - 3, 5, BAR.skew * 0.25);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fill();
}

function drawFuelBar() {
  const low = fuel <= 2;
  const shake = barShake > 0 ? barShake / 0.25 : 0;
  const ox = (Math.random() - 0.5) * 8 * shake, oy = (Math.random() - 0.5) * 5 * shake;
  ctx.save();
  ctx.translate(ox, oy);

  // Frame.
  const fh = BAR.segH + 10, fsk = BAR.skew * fh / BAR.segH;
  const fw = segX(FUEL_SEGMENTS - 1) + BAR.segW + 8 - BAR.x;
  segPath(BAR.x, BAR.y - 5, fw, fh, fsk);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = low ? `rgba(240,64,46,${0.6 + 0.4 * Math.sin(clock * 10)})` : "#fff";
  ctx.stroke();

  for (let i = 0; i < FUEL_SEGMENTS; i++) {
    const x = segX(i), part = Math.max(0, Math.min(1, fuel - i));
    if (part >= 1) fillSeg(x, BAR.y, low);
    else {
      segPath(x, BAR.y); ctx.fillStyle = "#3a3f55"; ctx.fill();
      if (part > 0) {
        // The burning segment drains from right to left.
        ctx.save();
        ctx.beginPath(); ctx.rect(x, BAR.y, (BAR.segW + BAR.skew) * part, BAR.segH); ctx.clip();
        fillSeg(x, BAR.y, low);
        ctx.restore();
      }
    }
    if (segFlash[i] > 0) {
      segPath(x, BAR.y);
      ctx.fillStyle = `rgba(255,255,255,${segFlash[i] / 0.18})`;
      ctx.fill();
    }
  }

  // Label and count above the bar, outlined so they read on any ground.
  ctx.font = "italic 900 15px system-ui, sans-serif";
  ctx.lineJoin = "round";
  const label = (text, x, color) => {
    ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.strokeText(text, x, BAR.y - 10);
    ctx.fillStyle = color; ctx.fillText(text, x, BAR.y - 10);
  };
  label("FUEL", BAR.x + 12, "#fff");
  if (boostLeft > 0) label("BOOST!", BAR.x + 62, "#ffc300");
  else if (fuel < 1) label("EMPTY", BAR.x + 62, "#f0402e");
  ctx.textAlign = "right";
  label(`${Math.ceil(fuel)}/${FUEL_SEGMENTS}`, BAR.x + fw, low ? "#f0402e" : "#fff");
  ctx.textAlign = "start";
  ctx.restore();

  // Spent segments tumbling away, plus a few sparks.
  for (const c of chunks) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - c.t / 1.1);
    ctx.translate(c.x + BAR.segW / 2, c.y + BAR.segH / 2);
    ctx.rotate(c.rot);
    fillSeg(-BAR.segW / 2 - BAR.skew / 2, -BAR.segH / 2, low);
    segPath(-BAR.segW / 2 - BAR.skew / 2, -BAR.segH / 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }
  for (const s of sparks) {
    ctx.globalAlpha = Math.max(0, 1 - s.t / 0.5);
    ctx.fillStyle = s.t < 0.15 ? "#fff" : "#ffc300";
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
}

// A small arrow at (x, y) pointing toward world point (tx, ty).
function dirArrow(x, y, tx, ty, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(ty - player.y, tx - player.x));
  ctx.beginPath();
  ctx.moveTo(8, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawThumb(spot, x, y, size, dim) {
  if (!(spot.img && spot.img.complete && spot.img.naturalWidth)) return;
  ctx.globalAlpha = dim ? 0.4 : 1;
  ctx.drawImage(spot.img, x, y, size, size);
  ctx.globalAlpha = 1;
}

function dot(x, y, r, fill, stroke, lw) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function checkBadge(x, y, r) {
  dot(x, y, r, "#3a9d5d", "#fff", 2);
  ctx.beginPath();
  ctx.moveTo(x - r * 0.45, y);
  ctx.lineTo(x - r * 0.1, y + r * 0.38);
  ctx.lineTo(x + r * 0.5, y - r * 0.35);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = Math.max(2, r * 0.3);
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.lineCap = "butt";
}

function drawObjectives() {
  const n = map.boroughs.length, allDone = visited.size === n;
  const px = BAR.x, py = BAR.y + BAR.segH + 22, pw = 300, rowH = 46, headH = 34;
  const ph = headH + (n + 1) * rowH + 14;
  const dist = s => Math.hypot(s.x - player.x, s.y - player.y);
  const todo = map.boroughs.filter(b => !visited.has(b.id));
  const nearest = todo.length ? todo.reduce((a, b) => dist(a.goal) < dist(b.goal) ? a : b) : null;

  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 10);
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Header: title, then one pip per borough.
  ctx.fillStyle = INK;
  ctx.font = "italic 900 14px system-ui, sans-serif";
  ctx.fillText("OBJECTIVES", px + 14, py + 22);
  for (let i = 0; i < n; i++) {
    const b = map.boroughs[i];
    dot(px + pw - 118 + i * 16, py + 17, 6, visited.has(b.id) ? "#3a9d5d" : "#d5dae3", INK, 1.5);
  }
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`${visited.size}/${n}`, px + pw - 12, py + 22);
  ctx.textAlign = "start";

  const row = (i, opts) => {
    const y = py + headH + i * rowH;
    if (opts.bg) {
      ctx.beginPath();
      ctx.roundRect(px + 6, y + 1, pw - 12, rowH - 2, 7);
      ctx.fillStyle = opts.bg;
      ctx.fill();
    }
    if (opts.stripe) { ctx.fillStyle = opts.stripe; ctx.fillRect(px + 8, y + 7, 4, rowH - 14); }
    drawThumb(opts.spot, px + 18, y + 5, 36, opts.done || opts.locked);
    if (opts.done) checkBadge(px + 50, y + 11, 9);

    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.fillStyle = opts.done || opts.locked ? "#8a90a0" : INK;
    ctx.fillText(opts.title, px + 62, y + 20);
    if (opts.done) {
      const w = ctx.measureText(opts.title).width;
      ctx.fillRect(px + 62, y + 15, w, 1.5);
    }
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillStyle = opts.subColor || "#667";
    ctx.fillText(opts.sub, px + 62, y + 37);

    if (opts.tag) {
      ctx.font = "bold 10px system-ui, sans-serif";
      const tw = ctx.measureText(opts.tag).width + 10;
      ctx.beginPath();
      ctx.roundRect(px + pw - 62 - tw, y + 9, tw, 15, 4);
      ctx.fillStyle = opts.tagColor;
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(opts.tag, px + pw - 57 - tw, y + 20);
    }
    if (opts.target) {
      dirArrow(px + pw - 22, y + 16, opts.target.x, opts.target.y, opts.arrowColor || INK);
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.fillStyle = "#445";
      ctx.textAlign = "center";
      ctx.fillText(Math.round(dist(opts.target) / 100), px + pw - 22, y + 38);
      ctx.textAlign = "start";
    }
  };

  map.boroughs.forEach((b, i) => {
    const done = visited.has(b.id);
    const justNow = done && clock - visitedAt[b.id] < 1;
    row(i, {
      spot: b.goal, done, title: b.goal.name, stripe: b.color,
      sub: done ? `${b.name} · visited` : b.name, subColor: done ? "#3a9d5d" : null,
      bg: justNow ? `rgba(58,157,93,${0.35 * (1 - (clock - visitedAt[b.id]))})`
        : b === nearest ? "#fff4c2" : null,
      tag: b === nearest ? "NEAREST" : null, tagColor: "#e0a800",
      target: done ? null : b.goal, arrowColor: "#e0a800",
    });
  });

  // Divider, then the finish.
  const fy = py + headH + n * rowH + 4;
  ctx.fillStyle = "#d5dae3";
  ctx.fillRect(px + 12, fy - 3, pw - 24, 1.5);
  const pulse = 0.5 + 0.5 * Math.sin(clock * 5);
  row(n + 0.1, {
    spot: map.start, done: won, locked: !allDone,
    title: `Return to ${map.start.name}`,
    sub: won ? "Finished!" : allDone ? "All boroughs done. Go!" : `Visit all ${n} boroughs first`,
    subColor: won ? "#3a9d5d" : allDone ? "#e0533d" : "#9aa",
    bg: allDone && !won ? `rgba(224,83,61,${0.12 + 0.12 * pulse})` : null,
    tag: allDone && !won ? "FINISH" : null, tagColor: "#e0533d",
    target: allDone && !won ? map.start : null, arrowColor: "#e0533d",
  });
}

// Pops in at the top center when you visit a borough.
function drawToast() {
  if (!toast) return;
  const age = clock - toast.t;
  const scale = age < 0.15 ? 0.6 + 0.4 * (age / 0.15) + 0.08 * Math.sin(age / 0.15 * Math.PI) : 1;
  const alpha = Math.min(1, ((toast.dur || 2.6) - age) / 0.4);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(canvas.width / 2, 80);
  ctx.scale(scale, scale);
  ctx.font = "italic 900 26px system-ui, sans-serif";
  const w = Math.max(ctx.measureText(toast.title).width, 220) + 48;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -34, w, 68, 12);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffc300";
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffc300";
  ctx.fillText(toast.title, 0, -2);
  ctx.font = "14px system-ui, sans-serif";
  ctx.fillStyle = "#fff";
  ctx.fillText(toast.sub, 0, 22);
  ctx.restore();
}

function drawHud() {
  ctx.fillStyle = "#333";
  ctx.font = "14px system-ui, sans-serif";
  const here = boroughAt(player.x, player.y);
  const where = onTrail ? `${onTrail.name} (+${TRAIL_SPEED} top speed)` : here ? here.name : "ice";
  ctx.fillText(`speed ${player.speed.toFixed(0)}   ${where}`,
               10, canvas.height - 12);

  drawObjectives();
  drawFuelBar();
  const hx = drawHearts(segX(FUEL_SEGMENTS) + 30, BAR.y - 4, hearts, MAX_HEARTS, hitAt);
  drawStats(hx + 20, BAR.y + 16, {
    time: runTime, rescued,
    yeti: yeti ? { dist: Math.hypot(yeti.x - player.x, yeti.y - player.y) } : { asleepIn: YETI_DELAY - runTime },
  });
  drawToast();

  if (state !== "play") {
    drawEndScreen({ state, reason, age: clock - endedAt, time: runTime, rescued,
                    visited: visited.size, total: map.boroughs.length,
                    bestTime: best.time, bestRescued: best.rescued, newBest });
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGround();
  // Trees are sorted by y: ones above the player go behind it, the rest in front.
  // Only walk the rows that are on screen.
  const top = camera.y - 20, bottom = camera.y + canvas.height + 60;
  const inV = (x, y) => x > camera.x - 150 && x < camera.x + canvas.width + 150 && y > top && y < bottom + 120;
  // Everything that stands up, sorted by y so nearer things overlap farther ones.
  const things = [];
  let i = 0;
  while (i < trees.length && trees[i].y < top) i++;
  for (; i < trees.length && trees[i].y < bottom; i++) {
    const t = trees[i];
    if (inV(t.x, t.y)) things.push({ y: t.y, draw: () => snowyPine(t.x, t.y + t.size * 0.4, t.size) });
  }
  const DRAW = { taxi: drawTaxi, pothole: drawPothole, cart: drawCart };
  for (const o of obstacles) {
    if (inV(o.x, o.y)) things.push({ y: o.y, draw: () => (o.kind === "pigeons" ? drawPigeons(o, clock) : DRAW[o.kind](o)) });
  }
  for (const p of people) if (inV(p.x, p.y)) things.push({ y: p.y, draw: () => drawPerson(p, clock) });
  if (yeti && inV(yeti.x, yeti.y)) things.push({ y: yeti.y, draw: drawYetiSprite });
  things.push({ y: player.y + (airLeft > 0 ? 1e6 : 0), draw: () => drawPlayerSprite({
    boost: boostLeft > 0 && state === "play",
    air: airLeft > 0 ? Math.sin(Math.PI * (1 - airLeft / AIR_TIME)) : 0,
    blink: invuln > 0 && Math.floor(clock * 10) % 2 === 0,
    trailColor: onTrail ? TRAIL_COLORS[onTrail.level] : null,
  }) });
  things.sort((a, b) => a.y - b.y);
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  for (const s of skids) {
    ctx.globalAlpha = Math.min(0.5, s.t / 2.5);
    ctx.fillStyle = "#7f95ad";
    ctx.fillRect(s.x - 3, s.y - 3, 6, 6);
  }
  ctx.globalAlpha = 1;
  for (const t of things) t.draw();
  for (const s of spray) {
    ctx.globalAlpha = Math.min(1, s.t * 3);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(110,145,190,0.5)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.font = "italic 900 30px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.lineJoin = "round";
  for (const p of popups) {
    ctx.globalAlpha = Math.min(1, p.t * 2);
    ctx.lineWidth = 6; ctx.strokeStyle = "#fff"; ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = "start";
  ctx.restore();
  drawSnowfall();
  drawArrows();
  drawMinimap();
  drawHud();
}

function showError(msg) {
  ctx.fillStyle = "#333";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText(msg, 10, 60);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

// fetch() of a local file is blocked on file:// pages, so this needs `make mapproto`.
// assets/map/nyc.js sets window.NYC_MAP, so this works from file:// too.
if (window.NYC_MAP) { setup(window.NYC_MAP); requestAnimationFrame(frame); }
else showError("Couldn't load assets/map/nyc.js. Run `make map` to build it.");
