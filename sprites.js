// sprites.js - cartoon sprite drawing helpers. Uses global `ctx` (defined in main.js).
var SPR_INK = "#1d1d2b";
var SPR_SHADOW = "rgba(70,105,145,0.22)";

function sprShadow(x, y, rx, ry) {
  ctx.fillStyle = SPR_SHADOW;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}
function sprInk(w) {
  ctx.strokeStyle = SPR_INK;
  ctx.lineWidth = w || 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
}
function sprRR(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function sprCircle(x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.stroke();
}
function sprRand(seed) {
  var s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function drawTaxi(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.a || 0);
  sprShadow(4, 6, 60, 32);
  sprInk(4);
  // wheels
  ctx.fillStyle = SPR_INK;
  [[-34, -29], [34, -29], [-34, 23], [34, 23]].forEach(function (w) { ctx.fillRect(w[0] - 11, w[1], 22, 6); });
  // body
  sprRR(-55, -27, 110, 54, 14);
  ctx.fillStyle = "#ffcc1a"; ctx.fill(); ctx.stroke();
  // checker stripe along both sides
  for (var i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? "#ffffff" : SPR_INK;
    ctx.fillRect(-40 + i * 8, -24, 8, 4);
    ctx.fillStyle = i % 2 ? SPR_INK : "#ffffff";
    ctx.fillRect(-40 + i * 8, 20, 8, 4);
  }
  // windshield + rear window
  ctx.fillStyle = "#9fd3f0";
  ctx.beginPath(); ctx.moveTo(18, -20); ctx.lineTo(32, -16); ctx.lineTo(32, 16); ctx.lineTo(18, 20); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-28, -18); ctx.lineTo(-38, -14); ctx.lineTo(-38, 14); ctx.lineTo(-28, 18); ctx.closePath();
  ctx.fill(); ctx.stroke();
  // roof
  sprRR(-28, -20, 46, 40, 8);
  ctx.fillStyle = "#ffd94a"; ctx.fill(); ctx.stroke();
  // snow lump
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(-16, -4, 10, 0, Math.PI * 2); ctx.arc(-8, 7, 9, 0, Math.PI * 2); ctx.arc(-20, 9, 7, 0, Math.PI * 2);
  ctx.fill();
  // headlights
  ctx.fillStyle = "#fffbe0";
  sprCircle(51, -17, 4, "#fffbe0"); sprCircle(51, 17, 4, "#fffbe0");
  // TAXI light
  sprRR(2, -8, 12, 16, 3);
  ctx.fillStyle = "#fff4b0"; ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.translate(8, 0); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = SPR_INK; ctx.font = "bold 7px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("TAXI", 0, 0);
  ctx.restore();
  ctx.restore();
}

function drawPothole(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  sprShadow(2, 4, 38, 22);
  sprInk(3);
  ctx.beginPath();
  for (var i = 0; i < 14; i++) {
    var t = i / 14 * Math.PI * 2, k = 0.8 + 0.2 * sprRand(i + 3);
    var px = Math.cos(t) * 35 * k, py = Math.sin(t) * 20 * k;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = "#3a3a46"; ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#23232d";
  ctx.beginPath(); ctx.ellipse(3, 3, 22, 11, 0, 0, Math.PI * 2); ctx.fill();
  // cone
  ctx.translate(44, -8);
  sprShadow(3, 14, 13, 5);
  ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(0, -16); ctx.lineTo(6, 12); ctx.closePath();
  ctx.fillStyle = "#ff7a1a"; ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffffff"; ctx.fillRect(-3.5, -3, 7, 4);
  sprRR(-11, 11, 22, 5, 2); ctx.fillStyle = "#ff7a1a"; ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawCart(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  sprShadow(0, 0, 44, 10);
  sprInk(3);
  // pole
  ctx.beginPath(); ctx.moveTo(0, -36); ctx.lineTo(0, -78); ctx.stroke();
  // box
  sprRR(-38, -40, 76, 32, 5);
  ctx.fillStyle = "#c9d2dc"; ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#e9eef3"; ctx.fillRect(-34, -36, 68, 6);
  ctx.fillStyle = "#e23b3b"; ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("HOT DOGS", 0, -20);
  // wheels
  sprCircle(-24, -7, 8, "#3b3b48"); sprCircle(24, -7, 8, "#3b3b48");
  ctx.fillStyle = "#c9d2dc"; ctx.beginPath(); ctx.arc(-24, -7, 3, 0, 7); ctx.arc(24, -7, 3, 0, 7); ctx.fill();
  // umbrella
  for (var i = 0; i < 6; i++) {
    var a0 = Math.PI + i * Math.PI / 6, a1 = a0 + Math.PI / 6;
    ctx.beginPath(); ctx.moveTo(0, -72);
    ctx.arc(0, -72, 40, a0, a1); ctx.closePath();
    ctx.fillStyle = i % 2 ? "#ffd23f" : "#e23b3b"; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, -72, 40, Math.PI, 0); ctx.closePath(); ctx.stroke();
  sprCircle(0, -112, 3, "#ffffff");
  ctx.restore();
}

function drawPigeons(o, clock) {
  ctx.save();
  var seed = o.seed || 0, fly = typeof o.flyT === "number" ? Math.min(1, Math.max(0, o.flyT)) : -1;
  if (fly >= 0) ctx.globalAlpha *= 1 - fly;
  for (var i = 0; i < 5; i++) {
    var ang = sprRand(seed + i * 7.3) * Math.PI * 2, rad = 8 + sprRand(seed + i * 3.1) * 27;
    var bx = o.x + Math.cos(ang) * rad, by = o.y + Math.sin(ang) * rad * 0.6;
    var dir = sprRand(seed + i) < 0.5 ? -1 : 1, bob = 0, lift = 0;
    if (fly >= 0) {
      bx += Math.cos(ang) * fly * 90; by += Math.sin(ang) * fly * 50; lift = fly * 70;
    } else {
      bob = Math.max(0, Math.sin(clock * 6 + i * 1.7 + seed)) * 4;
    }
    ctx.save();
    ctx.translate(bx, by);
    sprShadow(0, 6, 9, 3);
    ctx.translate(0, -lift);
    ctx.scale(dir, 1);
    sprInk(2.5);
    ctx.beginPath(); ctx.ellipse(0, 0, 10, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#9aa0ad"; ctx.fill(); ctx.stroke();
    if (fly >= 0) {
      var flap = Math.sin(clock * 30 + i) * 8;
      ctx.beginPath(); ctx.moveTo(-3, -3); ctx.lineTo(-10, -10 - flap); ctx.lineTo(4, -4); ctx.closePath();
      ctx.fillStyle = "#b8bdc8"; ctx.fill(); ctx.stroke();
    }
    var hx = 8, hy = -6 + bob;
    sprCircle(hx, hy, 5, "#6f7584");
    ctx.fillStyle = "#ffb03a"; ctx.beginPath(); ctx.moveTo(hx + 4, hy - 1); ctx.lineTo(hx + 9, hy + 1); ctx.lineTo(hx + 4, hy + 2); ctx.fill();
    ctx.fillStyle = SPR_INK; ctx.beginPath(); ctx.arc(hx + 1.5, hy - 1, 1.2, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawPerson(p, clock) {
  ctx.save();
  ctx.translate(p.x, p.y);
  // pulsing ring
  var ph = (clock % 0.7) / 0.7;
  ctx.save();
  ctx.globalAlpha *= 1 - ph;
  ctx.strokeStyle = "#ff3b3b"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(0, -4, 20 + 40 * ph, (20 + 40 * ph) * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  sprShadow(0, 0, 16, 5);
  sprInk(3);
  // legs
  ctx.fillStyle = "#2f3e5c";
  sprRR(-9, -14, 7, 14, 2); ctx.fill(); ctx.stroke();
  sprRR(2, -14, 7, 14, 2); ctx.fill(); ctx.stroke();
  // waving arm
  var wave = Math.sin(clock * 8) * 0.5;
  ctx.save(); ctx.translate(10, -30); ctx.rotate(-2.3 + wave);
  sprRR(-4, 0, 8, 18, 4); ctx.fillStyle = "#ff8a2b"; ctx.fill(); ctx.stroke();
  sprCircle(0, 20, 4, "#f2c39b");
  ctx.restore();
  // other arm
  sprRR(-17, -30, 8, 16, 4); ctx.fillStyle = "#ff8a2b"; ctx.fill(); ctx.stroke();
  // parka
  ctx.beginPath(); ctx.ellipse(0, -24, 13, 14, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#ff8a2b"; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-11, -22); ctx.lineTo(11, -22); ctx.moveTo(-12, -16); ctx.lineTo(12, -16); ctx.stroke();
  // head with hood
  sprCircle(0, -42, 9, "#fff2e0");
  sprCircle(0, -42, 6, "#f2c39b");
  ctx.fillStyle = SPR_INK;
  ctx.beginPath(); ctx.arc(-2, -43, 1.2, 0, 7); ctx.arc(2, -43, 1.2, 0, 7); ctx.fill();
  // label
  ctx.font = "bold 16px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.lineWidth = 4; ctx.strokeStyle = "#ffffff"; ctx.strokeText("HELP!", 0, -58);
  ctx.fillStyle = "#e0221f"; ctx.fillText("HELP!", 0, -58);
  ctx.restore();
}

function drawYeti(y, clock) {
  ctx.save();
  ctx.translate(y.x, y.y);
  sprShadow(0, 0, 42, 11);
  if (y.vx < 0) ctx.scale(-1, 1);
  sprInk(4);
  var sw = Math.sin(clock * 10);
  // legs
  ctx.fillStyle = "#f4f7fb";
  sprRR(-22 + sw * 5, -26, 18, 26, 8); ctx.fill(); ctx.stroke();
  sprRR(4 - sw * 5, -26, 18, 26, 8); ctx.fill(); ctx.stroke();
  // back arm
  function arm(x, rot) {
    ctx.save(); ctx.translate(x, -70); ctx.rotate(rot);
    sprRR(-8, 0, 16, 40, 8); ctx.fillStyle = "#e8eef5"; ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  arm(-30, 0.5 + sw * 0.7);
  // shaggy body
  var blobs = [[0, -55, 32], [-20, -70, 20], [20, -70, 20], [-22, -40, 18], [22, -40, 18], [0, -88, 22], [-14, -95, 13], [14, -95, 13]];
  blobs.forEach(function (b) { ctx.beginPath(); ctx.arc(b[0], b[1], b[2] + 2, 0, 7); ctx.stroke(); });
  ctx.fillStyle = "#ffffff";
  blobs.forEach(function (b) { ctx.beginPath(); ctx.arc(b[0], b[1], b[2], 0, 7); ctx.fill(); });
  // face
  ctx.beginPath(); ctx.ellipse(6, -80, 17, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#a9d6f2"; ctx.fill(); ctx.stroke();
  // eyes & brows
  ctx.fillStyle = "#ffffff"; sprInk(2.5);
  sprCircle(0, -84, 4, "#ffffff"); sprCircle(13, -84, 4, "#ffffff");
  ctx.fillStyle = SPR_INK; ctx.beginPath(); ctx.arc(1, -84, 2, 0, 7); ctx.arc(14, -84, 2, 0, 7); ctx.fill();
  sprInk(4);
  ctx.beginPath(); ctx.moveTo(-5, -93); ctx.lineTo(5, -88); ctx.moveTo(18, -93); ctx.lineTo(9, -88); ctx.stroke();
  // mouth
  ctx.beginPath(); ctx.ellipse(7, -72, 9, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#d8283a"; ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.moveTo(1, -77); ctx.lineTo(3, -73); ctx.lineTo(5, -77); ctx.moveTo(9, -77); ctx.lineTo(11, -73); ctx.lineTo(13, -77); ctx.fill();
  // front arm
  arm(30, -0.5 - sw * 0.7);
  ctx.restore();
}

function drawSnowmobile(p, opts) {
  opts = opts || {};
  var air = opts.air || 0, sc = 1 + 0.35 * air;
  ctx.save();
  if (opts.blink) ctx.globalAlpha *= 0.35;
  ctx.save();
  ctx.translate(p.x + 30 * air, p.y + 30 * air);
  ctx.rotate(p.angle || 0);
  sprShadow(0, 4, 36 * (1 - 0.3 * air), 20 * (1 - 0.3 * air));
  if (opts.trailColor) {
    ctx.strokeStyle = opts.trailColor; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(0, 0, 42, 26, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle || 0);
  ctx.scale(sc, sc);
  sprInk(3);
  // boost flame
  if (opts.boost) {
    var f = 14 + Math.random() * 14;
    ctx.fillStyle = "#ff8a1a";
    ctx.beginPath(); ctx.moveTo(-30, -10); ctx.lineTo(-30 - f, 0); ctx.lineTo(-30, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffe14a";
    ctx.beginPath(); ctx.moveTo(-30, -5); ctx.lineTo(-30 - f * 0.6, 0); ctx.lineTo(-30, 5); ctx.closePath(); ctx.fill();
  }
  // tread
  sprRR(-32, -12, 22, 24, 4); ctx.fillStyle = "#2a2a35"; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#555566"; ctx.lineWidth = 2;
  for (var i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-29 + i * 5, -10); ctx.lineTo(-29 + i * 5, 10); ctx.stroke(); }
  sprInk(3);
  // skis
  ctx.fillStyle = "#d9dee6";
  [-14, 14].forEach(function (sy) {
    ctx.beginPath(); ctx.moveTo(4, sy - 3); ctx.lineTo(28, sy - 3); ctx.quadraticCurveTo(34, sy - 3, 34, sy + 1);
    ctx.lineTo(4, sy + 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(10, sy); ctx.lineTo(10, sy * 0.5); ctx.stroke();
  });
  // body
  ctx.beginPath(); ctx.moveTo(-22, -13); ctx.lineTo(16, -11); ctx.quadraticCurveTo(30, 0, 16, 11); ctx.lineTo(-22, 13); ctx.closePath();
  ctx.fillStyle = "#e0533d"; ctx.fill(); ctx.stroke();
  // windshield
  ctx.beginPath(); ctx.moveTo(6, -10); ctx.quadraticCurveTo(14, 0, 6, 10); ctx.lineTo(2, 8); ctx.quadraticCurveTo(8, 0, 2, -8); ctx.closePath();
  ctx.fillStyle = "#a8dcf5"; ctx.fill(); ctx.stroke();
  // seat
  sprRR(-22, -8, 18, 16, 5); ctx.fillStyle = "#22222c"; ctx.fill(); ctx.stroke();
  // rider
  ctx.beginPath(); ctx.ellipse(-12, 0, 8, 11, 0, 0, Math.PI * 2); ctx.fillStyle = "#3a6fd8"; ctx.fill(); ctx.stroke();
  sprCircle(-10, 0, 7, "#ffd23f");
  ctx.fillStyle = "#2a2a35"; ctx.beginPath(); ctx.ellipse(-6, 0, 2.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFuelCan(x, y, size, clock) {
  ctx.save();
  var bob = Math.sin(clock * 3 + x * 0.01) * 6, s = size / 60;
  sprShadow(x, y + size * 0.55, size * 0.4 * (1 - bob / 30), size * 0.12);
  ctx.translate(x, y - Math.abs(bob));
  ctx.scale(s, s);
  sprInk(Math.min(6, 3.5 / s));
  // handle
  sprRR(-14, -32, 20, 10, 4); ctx.fillStyle = "#c8282a"; ctx.fill(); ctx.stroke();
  // spout
  ctx.beginPath(); ctx.moveTo(12, -24); ctx.lineTo(20, -34); ctx.lineTo(25, -30); ctx.lineTo(18, -21); ctx.closePath();
  ctx.fillStyle = "#e9c234"; ctx.fill(); ctx.stroke();
  // body
  sprRR(-20, -25, 40, 52, 6); ctx.fillStyle = "#e23b3b"; ctx.fill(); ctx.stroke();
  // embossed X
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-12, -15); ctx.lineTo(12, 17); ctx.moveTo(12, -15); ctx.lineTo(-12, 17); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(-16, -21, 5, 40);
  ctx.restore();
}

function drawRamp(r) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.a || 0);
  sprShadow(8, 8, 70, 50);
  sprInk(4);
  // wedge base (blue/wood side)
  sprRR(-65, -45, 130, 90, 10); ctx.fillStyle = "#4a7fc1"; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(29,29,43,0.35)"; ctx.lineWidth = 2;
  for (var i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-65 + i * 26, -45); ctx.lineTo(-65 + i * 26, 45); ctx.stroke(); }
  sprInk(3);
  // snow top (slopes up towards +x)
  ctx.beginPath(); ctx.moveTo(-60, -38); ctx.lineTo(58, -40); ctx.lineTo(58, 40); ctx.lineTo(-60, 38);
  ctx.quadraticCurveTo(-66, 0, -60, -38); ctx.closePath();
  ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.stroke();
  // lip
  ctx.fillStyle = "#d4e6f5"; ctx.fillRect(46, -38, 12, 76);
  // chevrons
  [-24, 10].forEach(function (cx) {
    ctx.beginPath(); ctx.moveTo(cx, -26); ctx.lineTo(cx + 22, 0); ctx.lineTo(cx, 26); ctx.lineTo(cx - 12, 26); ctx.lineTo(cx + 10, 0); ctx.lineTo(cx - 12, -26); ctx.closePath();
    ctx.fillStyle = "#ffd23f"; ctx.fill();
    ctx.strokeStyle = SPR_INK; ctx.lineWidth = 4; ctx.stroke();
  });
  ctx.restore();
}

function drawIcePatch(p, pattern) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.beginPath(); ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = pattern || "#cfe5f3"; ctx.fill();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.stroke();
  ctx.lineCap = "round"; ctx.lineWidth = 4; ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.moveTo(-p.rx * 0.5, -p.ry * 0.3); ctx.lineTo(-p.rx * 0.2, -p.ry * 0.5);
  ctx.moveTo(-p.rx * 0.35, -p.ry * 0.05); ctx.lineTo(-p.rx * 0.1, -p.ry * 0.22);
  ctx.moveTo(p.rx * 0.2, p.ry * 0.35); ctx.lineTo(p.rx * 0.45, p.ry * 0.18);
  ctx.stroke();
  ctx.restore();
}
