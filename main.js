"use strict";
// Snowmobile Rescue v0.2.0. v0.1.0 was the rescue loop from prototype/index.html; v0.2.0 adds drift (hold Down).
// The whole game: you're a snowmobile. People are stranded in the snow.
// Drive into them to rescue them; every rescue gives you fuel.
// Fuel always runs down, so keep saving people to keep going.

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
  if (e.key.toLowerCase() === "r" && !e.repeat) newRun();
});
addEventListener("keyup", e => { keys[e.key.toLowerCase()] = false; });
const held = (...names) => names.some(n => keys[n]);

// ---- Tuning -------------------------------------------------------------
const WORLD_W = 4000;
const WORLD_H = 3000;
const TREE_COUNT = 250;

const TURN = 3;       // radians per second
const ACCEL = 300;    // px/s^2
const BRAKE = 500;    // px/s^2
const FRICTION = 120; // px/s^2
const MAX_SPEED = 400;

const FUEL_SEGMENTS = 10;
const IDLE_DRAIN = 0.08;      // segments per second, even standing still
const DRIVE_DRAIN = 0.2;      // extra segments per second at top speed
const RESCUE_FUEL = 2;        // segments each rescue gives back
const BOOST_TIME = 0.8;       // seconds a boost lasts
const BOOST_SPEED = 750;      // top speed while boosting
const BOOST_KICK = 250;       // instant speed added on press

// Drift: hold Down while moving. You slide sideways while steering harder,
// leaving skid marks. Hold a drift long enough and letting go gives a free kick.
const GRIP = 25;              // normal: motion snaps to where you point
const DRIFT_GRIP = 1.5;       // drifting: motion only slowly follows the nose
const DRIFT_TURN = 1.8;       // steering is this much sharper while drifting
const DRIFT_DRAG = 60;        // px/s^2 slowdown while drifting (lighter than braking)
const DRIFT_MIN_SPEED = 80;   // too slow to drift below this
const DRIFT_KICK_TIME = 0.8;  // seconds of drifting needed to earn the kick
const DRIFT_KICK = 150;       // speed added when you let go of a long drift (0 = off)

const PEOPLE_ON_MAP = 5;      // a new person appears whenever one is rescued
const SPAWN_MIN_DIST = 600;   // new people appear at least this far away

// ---- Run state ----------------------------------------------------------
const camera = { x: 0, y: 0 };
let player, fuel, boostLeft, rescued, gameOver, people, popups, trees;
let driftTime, skids, spray;
let best = 0;
try { best = +localStorage.getItem("snowmobile-best") || 0; } catch {}

const rand = (a, b) => a + Math.random() * (b - a);

function spawnPerson() {
  for (;;) {
    const x = rand(60, WORLD_W - 60), y = rand(60, WORLD_H - 60);
    if (!player || Math.hypot(x - player.x, y - player.y) > SPAWN_MIN_DIST)
      return { x, y, r: 14, t: rand(0, 10) };
  }
}

function newRun() {
  player = { x: WORLD_W / 2, y: WORLD_H / 2, r: 16, angle: Math.PI / 2, speed: 0, vx: 0, vy: 0 };
  driftTime = 0;
  skids = [];
  spray = [];
  fuel = FUEL_SEGMENTS;
  boostLeft = 0;
  rescued = 0;
  gameOver = false;
  popups = [];
  trees = Array.from({ length: TREE_COUNT }, () => ({
    x: rand(0, WORLD_W), y: rand(0, WORLD_H), size: rand(14, 28),
  }));
  people = Array.from({ length: PEOPLE_ON_MAP }, spawnPerson);
}

function boost() {
  if (gameOver || fuel < 1) return;
  fuel -= 1;
  boostLeft = BOOST_TIME;
  player.speed += BOOST_KICK;
}

// ---- Update -------------------------------------------------------------
function update(dt) {
  for (const p of people) p.t += dt;
  for (const p of popups) { p.t -= dt; p.y -= 30 * dt; }
  popups = popups.filter(p => p.t > 0);
  for (const s of skids) s.t -= dt;
  skids = skids.filter(s => s.t > 0);
  for (const s of spray) { s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  spray = spray.filter(s => s.t > 0);
  if (gameOver) return;

  boostLeft = Math.max(0, boostLeft - dt);
  const topSpeed = boostLeft > 0 ? BOOST_SPEED : MAX_SPEED;
  const drifting = held("arrowdown", "s") && player.speed > DRIFT_MIN_SPEED;
  const turn = TURN * (drifting ? DRIFT_TURN : 1);
  if (held("arrowleft", "a")) player.angle -= turn * dt;
  if (held("arrowright", "d")) player.angle += turn * dt;
  if (held("arrowup", "w")) player.speed += ACCEL * dt;
  else player.speed -= (drifting ? DRIFT_DRAG : FRICTION) * dt;
  if (player.speed > topSpeed) player.speed = Math.max(topSpeed, player.speed - BRAKE * dt);
  player.speed = Math.max(0, player.speed);

  if (drifting) {
    driftTime += dt;
  } else if (driftTime > 0) {
    // Let go of a long drift: free burst of speed.
    if (driftTime >= DRIFT_KICK_TIME && DRIFT_KICK > 0) {
      player.speed += DRIFT_KICK;
      popups.push({ text: "Drift boost!", x: player.x, y: player.y - 30, t: 1, color: "#1e6fd9" });
    }
    driftTime = 0;
  }

  // Your motion swings toward where the snowmobile points: almost instantly
  // normally, slowly while drifting (that's the slide).
  const k = 1 - Math.exp(-(drifting ? DRIFT_GRIP : GRIP) * dt);
  player.vx += (Math.cos(player.angle) * player.speed - player.vx) * k;
  player.vy += (Math.sin(player.angle) * player.speed - player.vy) * k;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  if (player.x < player.r || player.x > WORLD_W - player.r) player.vx = 0;
  if (player.y < player.r || player.y > WORLD_H - player.r) player.vy = 0;
  player.x = Math.max(player.r, Math.min(WORLD_W - player.r, player.x));
  player.y = Math.max(player.r, Math.min(WORLD_H - player.r, player.y));

  if (drifting) {
    // Two skid marks from the skis, and snow kicked out sideways.
    const nx = -Math.sin(player.angle), ny = Math.cos(player.angle);
    for (const side of [-1, 1]) skids.push({ x: player.x + nx * side * 9, y: player.y + ny * side * 9, t: 2.5 });
    if (Math.random() < dt * 30) {
      const side = Math.random() < 0.5 ? -1 : 1;
      spray.push({ x: player.x, y: player.y, vx: nx * side * rand(60, 140) - player.vx * 0.2,
                   vy: ny * side * rand(60, 140) - player.vy * 0.2, t: rand(0.3, 0.6) });
    }
    if (skids.length > 600) skids.splice(0, skids.length - 600);
  }

  fuel -= (IDLE_DRAIN + DRIVE_DRAIN * Math.min(1, player.speed / MAX_SPEED)) * dt;

  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (Math.hypot(p.x - player.x, p.y - player.y) < p.r + player.r) {
      rescued += 1;
      fuel = Math.min(FUEL_SEGMENTS, fuel + RESCUE_FUEL);
      popups.push({ text: `Saved! +${RESCUE_FUEL} fuel`, x: p.x, y: p.y - 30, t: 1.2 });
      people[i] = spawnPerson();
    }
  }

  if (fuel <= 0) {
    fuel = 0;
    gameOver = true;
    if (rescued > best) {
      best = rescued;
      try { localStorage.setItem("snowmobile-best", best); } catch {}
    }
  }
}

// ---- Draw ---------------------------------------------------------------
const sx = x => x - camera.x;
const sy = y => y - camera.y;
const onScreen = (x, y, m) => x > -m && x < canvas.width + m && y > -m && y < canvas.height + m;

function drawTree(t) {
  const x = sx(t.x), y = sy(t.y), s = t.size;
  ctx.fillStyle = "#6b4a2b";
  ctx.fillRect(x - s * 0.12, y, s * 0.24, s * 0.5);
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.3);
  ctx.lineTo(x + s * 0.7, y + s * 0.1);
  ctx.lineTo(x - s * 0.7, y + s * 0.1);
  ctx.closePath();
  ctx.fillStyle = "#2f7d4a";
  ctx.fill();
}

function drawPerson(p) {
  const x = sx(p.x), y = sy(p.y);
  // Pulsing ring so they stand out against the snow.
  const pulse = (p.t * 1.5) % 1;
  ctx.beginPath();
  ctx.arc(x, y, 14 + pulse * 26, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(230,60,60,${1 - pulse})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Stick figure waving one arm.
  ctx.strokeStyle = "#333";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 8);            // body
  ctx.moveTo(x, y + 8); ctx.lineTo(x - 6, y + 16);       // legs
  ctx.moveTo(x, y + 8); ctx.lineTo(x + 6, y + 16);
  ctx.moveTo(x, y); ctx.lineTo(x - 8, y + 4);            // resting arm
  const wave = Math.sin(p.t * 8) * 0.6;
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(-1.2 + wave) * 12, y + Math.sin(-1.2 + wave) * 12);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y - 11, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#f0c8a0";
  ctx.fill();
  ctx.fillStyle = "#d33";
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("HELP!", x, y - 22);
  ctx.textAlign = "left";
}

function drawPlayer() {
  const px = sx(player.x), py = sy(player.y);
  ctx.beginPath();
  ctx.arc(px, py, player.r, 0, Math.PI * 2);
  ctx.fillStyle = "#e0533d";
  ctx.fill();
  if (boostLeft > 0) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#f5a623";
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + Math.cos(player.angle) * player.r * 1.8, py + Math.sin(player.angle) * player.r * 1.8);
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 3;
  ctx.stroke();
}

// Arrow at the screen edge pointing at the nearest person who's off screen.
function drawNearestArrow() {
  let near = null, nd = Infinity;
  for (const p of people) {
    const d = Math.hypot(p.x - player.x, p.y - player.y);
    if (d < nd) { nd = d; near = p; }
  }
  if (!near || onScreen(sx(near.x), sy(near.y), -20)) return;
  const cx = canvas.width / 2, cy = canvas.height / 2;
  const a = Math.atan2(sy(near.y) - cy, sx(near.x) - cx);
  const m = 40;
  const k = Math.min((cx - m) / Math.abs(Math.cos(a) || 1e-6), (cy - m) / Math.abs(Math.sin(a) || 1e-6));
  const x = cx + Math.cos(a) * k, y = cy + Math.sin(a) * k;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(16, 0); ctx.lineTo(-10, -11); ctx.lineTo(-10, 11);
  ctx.closePath();
  ctx.fillStyle = "#d33";
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#d33";
  ctx.font = "12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${Math.round(nd / 10)}m`, x - Math.cos(a) * 26, y - Math.sin(a) * 26 + 4);
  ctx.textAlign = "left";
}

function drawMinimap() {
  const mw = 200, mh = mw * WORLD_H / WORLD_W, pad = 10;
  const mx = canvas.width - mw - pad, my = pad;
  const kx = mw / WORLD_W, ky = mh / WORLD_H;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = "#555";
  ctx.lineWidth = 1;
  ctx.strokeRect(mx, my, mw, mh);
  ctx.fillStyle = "#9cc0a8";
  for (const t of trees) ctx.fillRect(mx + t.x * kx - 1, my + t.y * ky - 1, 2, 2);
  ctx.fillStyle = "#d33";
  for (const p of people) {
    ctx.beginPath();
    ctx.arc(mx + p.x * kx, my + p.y * ky, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#1e6fd9";
  ctx.strokeRect(mx + camera.x * kx, my + camera.y * ky,
                 Math.min(mw, canvas.width * kx), Math.min(mh, canvas.height * ky));
  ctx.beginPath();
  ctx.arc(mx + player.x * kx, my + player.y * ky, 4, 0, Math.PI * 2);
  ctx.fillStyle = "#222";
  ctx.fill();
}

function drawHud() {
  ctx.fillStyle = "#222";
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.fillText(`Rescued: ${rescued}`, 10, 32);
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillStyle = "#666";
  ctx.fillText(`best ${best}`, 10, 50);

  const segW = 22, segH = 14, gap = 4, gx = 10, gy = 76;
  ctx.fillStyle = fuel < 3 ? "#d33" : "#333";
  ctx.font = "14px system-ui, sans-serif";
  ctx.fillText("fuel", gx, gy - 6);
  for (let i = 0; i < FUEL_SEGMENTS; i++) {
    const x = gx + i * (segW + gap);
    ctx.fillStyle = "#cfd8df";
    ctx.fillRect(x, gy, segW, segH);
    ctx.fillStyle = fuel < 3 ? "#d9452b" : "#3a9d5d";
    ctx.fillRect(x, gy, segW * Math.max(0, Math.min(1, fuel - i)), segH);
  }
}

function drawGameOver() {
  ctx.fillStyle = "rgba(20,30,40,0.6)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.font = "bold 42px system-ui, sans-serif";
  ctx.fillText("Out of fuel", canvas.width / 2, canvas.height / 2 - 30);
  ctx.font = "24px system-ui, sans-serif";
  ctx.fillText(`You rescued ${rescued} ${rescued === 1 ? "person" : "people"}`, canvas.width / 2, canvas.height / 2 + 10);
  ctx.font = "18px system-ui, sans-serif";
  ctx.fillText(rescued >= best && rescued > 0 ? "New best!" : `Best: ${best}`, canvas.width / 2, canvas.height / 2 + 40);
  ctx.fillText("Press R to go again", canvas.width / 2, canvas.height / 2 + 72);
  ctx.textAlign = "left";
}

function draw() {
  camera.x = Math.max(0, Math.min(WORLD_W - canvas.width, player.x - canvas.width / 2));
  camera.y = Math.max(0, Math.min(WORLD_H - canvas.height, player.y - canvas.height / 2));
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Skid marks fade out on the snow.
  for (const s of skids) {
    ctx.fillStyle = `rgba(120,135,150,${Math.min(0.5, s.t * 0.25)})`;
    ctx.fillRect(sx(s.x) - 2, sy(s.y) - 2, 4, 4);
  }

  // Draw top-to-bottom so nearer things overlap farther ones.
  const things = [
    ...trees.map(t => ({ x: t.x, y: t.y, draw: () => drawTree(t) })),
    ...people.map(p => ({ x: p.x, y: p.y, draw: () => drawPerson(p) })),
    { x: player.x, y: player.y, draw: drawPlayer },
  ].filter(t => onScreen(sx(t.x), sy(t.y), 60));
  things.sort((a, b) => a.y - b.y);
  for (const t of things) t.draw();

  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#c5d3df";
  ctx.lineWidth = 1;
  for (const s of spray) {
    ctx.beginPath();
    ctx.arc(sx(s.x), sy(s.y), 3 + (0.6 - s.t) * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  for (const p of popups) {
    ctx.globalAlpha = Math.min(1, p.t * 2);
    ctx.fillStyle = p.color || "#2a8a4a";
    ctx.font = "bold 18px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(p.text, sx(p.x), sy(p.y));
    ctx.textAlign = "left";
    ctx.globalAlpha = 1;
  }

  drawNearestArrow();
  drawMinimap();
  drawHud();
  if (gameOver) drawGameOver();
}

newRun();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
