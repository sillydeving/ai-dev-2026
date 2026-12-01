#!/usr/bin/env python3
"""Render the snowmobile (12 headings) and yeti (3 frames) sprites into assets/sprites/.

The snowmobile is a tiny 3D model made of boxes and wedges. Each heading is
projected with the same 3/4 camera tilt, so the rider stays upright and the
lighting stays fixed while the sled turns (rotating one image wouldn't do that).

Usage: python3 -I tools/build_sprites.py [out_dir]
Output: snowmobile-000.svg ... snowmobile-330.svg. The number is the heading in
degrees, in the game's convention: 0 = east (right), 90 = south (down), clockwise.
Also yeti-run-1.svg, yeti-run-2.svg (alternate for the chase) and yeti-grab.svg
(when it catches you). The yeti faces right; mirror it to face left.
"""
import math
import os
import sys

SIZE = 64             # viewBox is SIZE x SIZE
ANCHOR = (32, 38)     # where the sled's ground center lands in the image
SCALE = 1.1           # model units -> px
TILT = math.radians(52)  # camera tilt from straight down
INK = "#1d1d2b"
STROKE = 1.0

# Light comes from the upper left, slightly toward the camera.
_L = (-0.55, -0.35, 0.75)
_n = math.sqrt(sum(c * c for c in _L))
LIGHT = tuple(c / _n for c in _L)
VIEW = (0.0, math.sin(TILT), math.cos(TILT))  # toward the camera, world coords

# Colors.
SLED = "#e0533d"      # same red as the player dot in the prototype
SLED_DARK = "#b23a2a"
TRACK = "#3a3f4f"
SEAT = "#3b3e52"
SKI = "#7d8699"
GLASS = "#9fd6f2"
JACKET = "#3f8cff"
PANTS = "#35508a"
HELMET = "#ffc300"
VISOR = "#1d1d2b"
LAMP = "#fff3a6"
TAIL = "#ffd23d"


def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def centroid(pts): return tuple(sum(p[i] for p in pts) / len(pts) for i in range(3))


def solid(faces, color):
    """A convex solid: faces are vertex lists in model coords (x fwd, y right, z up)."""
    return {"faces": faces, "color": color}


def box(x0, x1, y0, y1, z0, z1, color):
    v = lambda x, y, z: (x, y, z)
    return solid([
        [v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0)],
        [v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)],
        [v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)],
        [v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1)],
        [v(x0, y0, z0), v(x0, y1, z0), v(x0, y1, z1), v(x0, y0, z1)],
        [v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1)],
    ], color)


def prism(profile, y0, y1, color):
    """Extrude a convex side profile [(x, z), ...] across y0..y1."""
    a = [(x, y0, z) for x, z in profile]
    b = [(x, y1, z) for x, z in profile]
    faces = [a, b]
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        faces.append([a[i], a[j], b[j], b[i]])
    return solid(faces, color)


def model():
    parts = []
    # Skis: flat plank plus an upturned tip, one each side.
    for y in (-7.5, 5):
        parts.append(prism([(4, 0), (20, 0), (20, 1.2), (4, 1.2)], y, y + 2.5, SKI))
        parts.append(prism([(20, 0), (24, 3.2), (23, 4), (19.5, 1.2)], y, y + 2.5, SKI))
        # Ski strut up to the hood.
        parts.append(box(11, 13, y + 0.5, y + 2, 1.2, 4, TRACK))
    # Track tunnel at the back.
    parts.append(box(-15, 2, -4.5, 4.5, 0, 4, TRACK))
    # Hood: wedge sloping down to the nose.
    parts.append(prism([(0, 3.5), (17, 3.5), (19, 5.5), (8, 10), (0, 9)], -6.5, 6.5, SLED))
    # Rear body under the seat.
    parts.append(prism([(-18, 3), (0, 3), (0, 7.5), (-17, 7.5)], -6, 6, SLED_DARK))
    # Taillight on the back of the body.
    parts.append(box(-18.6, -18, -3, 3, 4.5, 6.5, TAIL))
    # Seat.
    parts.append(box(-15, -1, -4.5, 4.5, 7.5, 9.5, SEAT))
    # Windshield.
    parts.append(prism([(5, 10), (8, 9.5), (6, 15), (3.5, 15)], -5.5, 5.5, GLASS))
    # Headlight on the nose.
    parts.append(prism([(17.5, 5.6), (18.8, 5.6), (18.2, 7.2), (16.8, 7.2)], -2.5, 2.5, LAMP))
    # Handlebar.
    parts.append(box(2.5, 4, -7, 7, 11.5, 12.8, INK))
    # Rider: legs, torso, arms reaching the bars.
    parts.append(box(-9, -1, -4.5, -1, 9.5, 12, PANTS))
    parts.append(box(-9, -1, 1, 4.5, 9.5, 12, PANTS))
    parts.append(prism([(-10, 12), (-3, 12), (-2, 21), (-8, 21)], -4.5, 4.5, JACKET))
    for y in (-6.5, 4.5):
        parts.append(prism([(-5, 18), (-2, 19.5), (4, 12.8), (2.5, 11.5)], y, y + 2, JACKET))
    # Head: a sphere, drawn as a circle with a visor.
    parts.append({"sphere": (-5.5, 0, 24.5), "r": 3.8, "color": HELMET})
    return parts


def world(p, th):
    x, y, z = p
    c, s = math.cos(th), math.sin(th)
    return (x * c - y * s, x * s + y * c, z)


def screen(P):
    X, Y, Z = P
    return (ANCHOR[0] + X * SCALE, ANCHOR[1] + (Y * math.cos(TILT) - Z * math.sin(TILT)) * SCALE)


def depth(P):
    return dot(P, VIEW)


def shade(hex_color, n):
    k = 0.78 + 0.35 * max(0.0, dot(n, LIGHT))
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return "#%02x%02x%02x" % tuple(min(255, round(c * k)) for c in (r, g, b))


def fmt(pts):
    return " ".join("%.1f,%.1f" % p for p in pts)


def render(deg):
    th = math.radians(deg)
    out = []
    # Ground shadow: the sled's footprint, slightly blurred by an offset.
    foot = [(-18, -8, 0), (24, -8, 0), (24, 7.5, 0), (-18, 7.5, 0)]
    shadow = [screen(world((x + 1.5, y + 1.5, z), th)) for x, y, z in foot]
    out.append('<polygon points="%s" fill="#1d1d2b" fill-opacity="0.22" stroke="#1d1d2b" '
               'stroke-opacity="0.22" stroke-width="5" stroke-linejoin="round"/>' % fmt(shadow))

    items = []
    for part in model():
        if "sphere" in part:
            C = world(part["sphere"], th)
            items.append((depth(C), part, C))
            continue
        verts = [v for f in part["faces"] for v in f]
        items.append((depth(world(centroid(verts), th)), part, None))
    items.sort(key=lambda it: it[0])

    for _, part, C in items:
        if C is not None:
            cx, cy = screen(C)
            r = part["r"] * SCALE
            out.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s"/>' % (cx, cy, r, part["color"]))
            # Visor faces the heading; hide it when the rider faces away from the camera.
            fx, fy = math.cos(th), math.sin(th)
            if fy > -0.6:
                vx, vy = cx + fx * r * 0.5, cy + fy * r * 0.5 * math.cos(TILT) + r * 0.15
                out.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" stroke="none"/>'
                           % (vx, vy, r * (0.4 + 0.25 * max(0, fy)), r * 0.32, VISOR))
            out.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="#fff" fill-opacity="0.7" stroke="none"/>'
                       % (cx - r * 0.35, cy - r * 0.4, r * 0.28, r * 0.18))
            continue
        verts = [v for f in part["faces"] for v in f]
        mid = centroid(verts)
        faces = []
        for f in part["faces"]:
            n = cross(sub(f[1], f[0]), sub(f[2], f[0]))
            if dot(n, sub(centroid(f), mid)) < 0:
                n = tuple(-c for c in n)
            n = world(n, th)
            ln = math.sqrt(dot(n, n)) or 1
            n = tuple(c / ln for c in n)
            if dot(n, VIEW) <= 1e-6:
                continue  # facing away from the camera
            faces.append('<polygon points="%s" fill="%s"/>'
                         % (fmt([screen(world(v, th)) for v in f]), shade(part["color"], n)))
        out.extend(faces)

    return ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">\n'
            '  <!-- Snowmobile, heading %d deg (0 = east, clockwise). Generated by tools/build_sprites.py. -->\n'
            '  <g stroke="%s" stroke-width="%s" stroke-linejoin="round" stroke-linecap="round">\n    %s\n  </g>\n</svg>\n'
            % (SIZE, SIZE, SIZE, SIZE, deg, INK, STROKE, "\n    ".join(out)))


# ---------- yeti ----------
# Drawn flat (side-ish 3/4 view) in a 200 x 200 box, feet on y = 188, like the landmark art.
FUR = "#f6f8ff"
FUR_SHADE = "#dbe2f5"
SKIN = "#8fa6db"
SKIN_DARK = "#6f86bf"
HORN = "#ecd9a6"
MOUTH = "#3a1f3a"
TONGUE = "#e86a7a"


def shaggy(cx, cy, rx, ry, n=30, jag=0.11, start=0.0):
    """A blob with a zigzag fur edge."""
    pts = []
    for i in range(n * 2):
        a = start + i * math.pi / n
        k = 1.0 if i % 2 == 0 else 1.0 - jag
        pts.append((cx + math.cos(a) * rx * k, cy + math.sin(a) * ry * k))
    return "M" + " L".join("%.1f %.1f" % p for p in pts) + " Z"


def limb(x0, y0, x1, y1, w):
    """A furry limb from (x0, y0) to (x1, y1): a rotated shaggy capsule."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    ln = math.hypot(x1 - x0, y1 - y0)
    ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
    return ('<path d="%s" fill="%s" transform="rotate(%.1f %.1f %.1f)"/>'
            % (shaggy(cx, cy, ln / 2 + w * 0.35, w / 2, n=12, jag=0.18), FUR, ang, cx, cy))


def hand(x, y, ang, claws=False):
    """Blue palm; on the grab frame, three white claws fanned along ang (degrees)."""
    out = '<ellipse cx="%.1f" cy="%.1f" rx="12" ry="10" fill="%s"/>' % (x, y, SKIN)
    if claws:
        for k in (-1, 0, 1):
            a = math.radians(ang + k * 28)
            tx, ty = x + math.cos(a) * 22, y + math.sin(a) * 22
            bx, by = x + math.cos(a) * 10, y + math.sin(a) * 10
            px, py = -math.sin(a) * 3.5, math.cos(a) * 3.5
            out += ('<path d="M%.1f %.1f L%.1f %.1f L%.1f %.1f Z" fill="#fff" stroke-width="3"/>'
                    % (bx + px, by + py, tx, ty, bx - px, by - py))
    return out


def foot(x, y, lift=0.0):
    return ('<path d="M%.1f %.1f q-4 -14 14 -14 q20 0 24 10 q2 6 -6 6 Z" fill="%s"/>'
            % (x - 16, y - lift, SKIN_DARK))


def yeti(frame):
    out = []
    grab = frame == "grab"
    swing = {"run-1": 1, "run-2": -1, "grab": 0}[frame]
    out.append('<ellipse cx="100" cy="190" rx="58" ry="7" fill="#1d1d2b" fill-opacity="0.18" stroke="none"/>')

    # Back arm and back leg first, so the body overlaps them.
    if grab:
        out.append(limb(66, 112, 30, 46, 28) + hand(28, 40, -115, True))
    else:
        # Both arms reach toward whoever it's chasing; they bob in turn.
        ex, ey = 164, 100 + 12 * swing
        out.append(limb(80, 112, ex, ey, 26) + hand(ex + 4, ey, 0))
    leg_lift = lambda front: 12 if (swing > 0) == front and swing else 0
    bx = 80 - 16 * swing
    out.append(limb(84, 140, bx, 176 - leg_lift(False), 28))
    out.append(foot(bx, 188, leg_lift(False)))

    # Body: big shaggy snowball with a shaded belly.
    out.append('<path d="%s" fill="%s"/>' % (shaggy(100, 102, 56, 54, n=24, start=0.1), FUR))
    out.append('<ellipse cx="104" cy="122" rx="32" ry="28" fill="%s" stroke="none"/>' % FUR_SHADE)
    for x, y in ((90, 120), (108, 134)):
        out.append('<path d="M%d %d q5 -8 10 0" fill="none" stroke-width="3"/>' % (x, y))

    # Horns, curling back.
    out.append('<path d="M80 58 q-26 -6 -26 -30 q12 14 34 16 Z" fill="%s"/>' % HORN)
    out.append('<path d="M126 52 q10 -26 34 -22 q-18 6 -24 28 Z" fill="%s"/>' % HORN)
    out.append('<path d="%s" fill="%s"/>' % (shaggy(108, 62, 32, 20, n=14, jag=0.2, start=3.3), FUR))

    # Face: blue skin, angry brows, eyes looking right, fanged mouth.
    out.append('<ellipse cx="120" cy="82" rx="27" ry="23" fill="%s"/>' % SKIN)
    for ex in (110, 133):
        out.append('<circle cx="%d" cy="76" r="7.5" fill="#fff"/>' % ex)
        out.append('<circle cx="%d" cy="77" r="3.8" fill="#1d1d2b" stroke="none"/>' % (ex + 3))
    out.append('<path d="M100 64 l17 7 M143 64 l-15 7" fill="none" stroke-width="5"/>')
    if grab:
        out.append('<path d="M106 88 q15 -6 29 0 q2 18 -14 20 q-16 -2 -15 -20 Z" fill="%s"/>' % MOUTH)
        out.append('<ellipse cx="121" cy="101" rx="8" ry="4.5" fill="%s" stroke="none"/>' % TONGUE)
        out.append('<path d="M110 89 l3 8 l3 -8 Z M125 89 l3 8 l3 -8 Z" fill="#fff" stroke-width="2"/>')
    else:
        out.append('<path d="M108 91 q14 7 27 -2 q-2 9 -13 10 q-12 -1 -14 -8 Z" fill="%s"/>' % MOUTH)
        out.append('<path d="M113 92 l3 6 l3 -5 Z M125 93 l3 5 l3 -6 Z" fill="#fff" stroke-width="2"/>')

    # Front leg and front arm on top.
    fx = 118 + 16 * swing
    out.append(limb(114, 142, fx, 176 - leg_lift(True), 30))
    out.append(foot(fx + 4, 188, leg_lift(True)))
    if grab:
        out.append(limb(142, 112, 174, 48, 28) + hand(176, 42, -65, True))
    else:
        ex, ey = 178, 120 - 12 * swing
        out.append(limb(136, 120, ex, ey, 28) + hand(ex + 4, ey, 0))

    return ('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">\n'
            '  <!-- Yeti, %s. Faces right; mirror to face left. Generated by tools/build_sprites.py. -->\n'
            '  <g stroke="%s" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">\n    %s\n  </g>\n</svg>\n'
            % (frame, INK, "\n    ".join(out)))


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "assets", "sprites")
    os.makedirs(out_dir, exist_ok=True)
    for deg in range(0, 360, 30):
        path = os.path.join(out_dir, "snowmobile-%03d.svg" % deg)
        with open(path, "w") as f:
            f.write(render(deg))
    for frame in ("run-1", "run-2", "grab"):
        with open(os.path.join(out_dir, "yeti-%s.svg" % frame), "w") as f:
            f.write(yeti(frame))
    print("wrote 12 snowmobile and 3 yeti sprites to", os.path.normpath(out_dir))


if __name__ == "__main__":
    main()
