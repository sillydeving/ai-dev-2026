// HUD drawing helpers (screen space). Loaded before main.js; reads ctx, canvas, INK, clock at call time.

var HUD_GOLD = "#ffc300", HUD_RED = "#f0402e", HUD_GREEN = "#3a9d5d";

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  var m = Math.floor(sec / 60), s = sec % 60;
  return m + ":" + (s < 10 ? "0" : "") + s;
}

function heartPath(x, y, s) {
  var w = s * 0.55;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.28);
  ctx.bezierCurveTo(x, y + s * 0.05, x - w * 0.15, y, x - w * 0.5, y);
  ctx.bezierCurveTo(x - w * 0.95, y, x - w, y + s * 0.3, x - w, y + s * 0.35);
  ctx.bezierCurveTo(x - w, y + s * 0.6, x - w * 0.4, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x + w * 0.4, y + s * 0.8, x + w, y + s * 0.6, x + w, y + s * 0.35);
  ctx.bezierCurveTo(x + w, y + s * 0.3, x + w * 0.95, y, x + w * 0.5, y);
  ctx.bezierCurveTo(x + w * 0.15, y, x, y + s * 0.05, x, y + s * 0.28);
  ctx.closePath();
}

function hudHeart(cx, y, s, full) {
  heartPath(cx, y, s);
  ctx.fillStyle = full ? HUD_RED : "#3a3f55";
  ctx.fill();
  ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.strokeStyle = INK;
  ctx.stroke();
  if (full) {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.27, y + s * 0.25, s * 0.09, s * 0.06, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHearts(x, y, hearts, max, hitAt) {
  var S = 26, STEP = 30;
  ctx.save();
  for (var i = 0; i < max; i++) hudHeart(x + i * STEP + S * 0.55, y, S, i < hearts);
  if (hitAt != null && hearts >= 0 && hearts < max) {
    var t = (clock - hitAt) / 0.6;
    if (t >= 0 && t < 1) {
      var sc = 1 + 0.6 * t, cx = x + hearts * STEP + S * 0.55, cy = y + S / 2;
      ctx.globalAlpha = 1 - t;
      ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
      hudHeart(cx, y, S, true);
    }
  }
  ctx.restore();
  return x + max * STEP;
}

function hudText(str, x, y, color) {
  ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = INK;
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  return x + ctx.measureText(str).width;
}

function drawStats(x, y, info) {
  ctx.save();
  ctx.font = "italic 900 15px system-ui, sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  x = hudText("TIME " + fmtTime(info.time) + "   RESCUED " + info.rescued, x, y, "#fff");
  var yt = info.yeti;
  if (yt) {
    x += 24;
    if (yt.asleepIn != null) {
      if (yt.asleepIn <= 20) hudText("YETI WAKES " + fmtTime(Math.ceil(yt.asleepIn)), x, y, HUD_GOLD);
    } else if (yt.dist != null) {
      var near = yt.dist < 1500;
      if (near) ctx.globalAlpha = 0.65 + 0.35 * Math.sin(clock * 10);
      hudText("YETI " + Math.round(yt.dist / 100), x, y, near ? HUD_RED : "#c9a2ff");
    }
  }
  ctx.restore();
}

var END_TITLES = { fuel: "OUT OF FUEL", hearts: "WIPED OUT", yeti: "THE YETI GOT YOU!" };
var END_SUBS = {
  won: "All five boroughs and back to Pier 60",
  fuel: "Rescue people and grab cans and food to refuel",
  hearts: "Dodge the taxis, potholes, carts and pigeons",
  yeti: "Keep moving: ski trails and boosts outrun it"
};

function hudRoundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draws a row of [text, color] segments centered at cx.
function hudRow(segs, cx, y) {
  var w = 0, i;
  for (i = 0; i < segs.length; i++) w += ctx.measureText(segs[i][0]).width;
  var x = cx - w / 2;
  for (i = 0; i < segs.length; i++) x = hudText(segs[i][0], x, y, segs[i][1]);
}

function drawEndScreen(s) {
  var W = canvas.width, H = canvas.height, age = s.age || 0;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  var fade = Math.min(1, age / 0.4);
  ctx.fillStyle = "rgba(15,20,35," + (0.6 * (1 - Math.pow(1 - fade, 2))) + ")";
  ctx.fillRect(0, 0, W, H);

  // Pop-in with overshoot (easeOutBack) over 0.25 s.
  var p = Math.min(1, age / 0.25), c1 = 1.70158, c3 = c1 + 1;
  var sc = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  var cx = W / 2, cy = H / 2, pw = 480, ph = 270;
  ctx.translate(cx, cy); ctx.scale(Math.max(0.01, sc), Math.max(0.01, sc));
  ctx.globalAlpha = Math.min(1, p * 2);

  hudRoundRect(-pw / 2, -ph / 2, pw, ph, 16);
  ctx.fillStyle = INK; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = HUD_GOLD; ctx.stroke();

  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  var won = s.state === "won";
  ctx.font = "italic 900 44px system-ui, sans-serif";
  hudRow([[won ? "YOU MADE IT!" : (END_TITLES[s.reason] || "GAME OVER"), won ? HUD_GOLD : HUD_RED]], 0, -70);

  ctx.font = "italic 900 16px system-ui, sans-serif";
  hudRow([[won ? END_SUBS.won : (END_SUBS[s.reason] || ""), "#d8dcea"]], 0, -38);

  ctx.font = "italic 900 18px system-ui, sans-serif";
  var row1 = [["Time " + fmtTime(s.time), "#fff"]];
  if (s.newBest) row1.push(["  NEW BEST!", HUD_GOLD]);
  else if (s.bestTime != null) row1.push(["  best " + fmtTime(s.bestTime), "#9aa0b4"]);
  hudRow(row1, 0, 8);
  var row2 = [["Boroughs " + s.visited + "/" + s.total + "   Rescued " + s.rescued, "#fff"]];
  if (s.bestRescued != null) row2.push(["  best " + s.bestRescued, "#9aa0b4"]);
  hudRow(row2, 0, 40);

  ctx.font = "italic 900 16px system-ui, sans-serif";
  ctx.globalAlpha *= 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(clock * 4));
  hudRow([["Press R to play again", HUD_GREEN]], 0, 100);
  ctx.restore();
}
