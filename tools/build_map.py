"""Build assets/map/nyc.json from NYC borough boundaries.

Dev-time only (Python 3 stdlib). The game just loads the JSON.

Source data: NYC Dept. of City Planning borough boundaries, shoreline-clipped
(GeoJSON, lon/lat). Copy used:
  https://raw.githubusercontent.com/dwillis/nyc-maps/master/boroughs.geojson

Usage:
  python3 tools/build_map.py path/to/boroughs.geojson [assets/map/nyc.json]
"""
import json
import math
import os
import re
import sys

WORLD = 42000          # square world, pixels
MARGIN = 0.05          # frozen water around the city, fraction of WORLD
MAIN_POINTS = 70       # target points for each borough's biggest landmass
MIN_PIECE = 0.03       # keep extra landmasses >= this fraction of the borough's biggest

BOROUGHS = {  # BoroName -> (id, fill color)
    "Manhattan": ("manhattan", "#f3efe6"),
    "Bronx": ("bronx", "#eef2f6"),
    "Queens": ("queens", "#f1eef6"),
    "Brooklyn": ("brooklyn", "#f6efef"),
    "Staten Island": ("staten", "#eef6f0"),
}
ORDER = ["manhattan", "bronx", "queens", "brooklyn", "staten"]
NAMES = {"manhattan": "Manhattan", "bronx": "The Bronx", "queens": "Queens",
         "brooklyn": "Brooklyn", "staten": "Staten Island"}

# Everything below is (lon, lat).
# name, (lon, lat), icon (a cartoon SVG in assets/landmarks/).
GOALS = {
    "manhattan": ("Times Square", (-73.9855, 40.7580), "times-square"),
    "bronx": ("Yankee Stadium", (-73.9262, 40.8296), "yankee-stadium"),
    "queens": ("Unisphere", (-73.8470, 40.7465), "unisphere"),
    "brooklyn": ("Coney Island", (-73.9776, 40.5741), "coney-island"),
    "staten": ("St. George Ferry Terminal", (-74.0730, 40.6437), "st-george"),
}
GOAL_R = 130  # small, so you have to aim for it
START = ("Pier 60", (-74.0083, 40.7470), "pier-60")  # on the West Side Hwy, by the pier
START_R = 130

BRIDGES = [
    ("George Washington Bridge", [(-73.9440, 40.8505), (-73.9660, 40.8535)]),
    ("RFK Bridge", [(-73.9330, 40.8010), (-73.9250, 40.7960), (-73.9180, 40.7790)]),
    ("Queensboro Bridge", [(-73.9615, 40.7590), (-73.9420, 40.7520)]),
    ("Williamsburg Bridge", [(-73.9800, 40.7160), (-73.9620, 40.7110)]),
    ("Manhattan Bridge", [(-73.9946, 40.7135), (-73.9877, 40.7034)]),
    ("Brooklyn Bridge", [(-74.0010, 40.7090), (-73.9930, 40.7020)]),
    ("Verrazzano-Narrows Bridge", [(-74.0560, 40.6040), (-74.0330, 40.6110)]),
]

# Major roads, drawn as ski trails. level: green (avenue), blue (parkway), black (expressway).
# Hand-placed waypoints, roughly following the real roads.
TRAIL_WIDTH = 160
TRAILS = [
    # Manhattan
    ("West Side Hwy", "black", [(-74.0150, 40.7040), (-74.0130, 40.7150), (-74.0100, 40.7300),
                                (-74.0080, 40.7500), (-73.9970, 40.7700), (-73.9870, 40.7880),
                                (-73.9740, 40.8050), (-73.9600, 40.8250), (-73.9470, 40.8460),
                                (-73.9330, 40.8650), (-73.9220, 40.8760), (-73.9140, 40.8890),
                                (-73.9070, 40.9050)]),
    ("FDR Drive", "black", [(-74.0110, 40.7030), (-74.0000, 40.7070), (-73.9780, 40.7110),
                            (-73.9730, 40.7250), (-73.9720, 40.7400), (-73.9650, 40.7550),
                            (-73.9530, 40.7700), (-73.9420, 40.7840), (-73.9370, 40.7980),
                            (-73.9300, 40.8100)]),
    ("Broadway", "green", [(-74.0130, 40.7050), (-74.0060, 40.7200), (-73.9940, 40.7350),
                           (-73.9890, 40.7420), (-73.9855, 40.7580), (-73.9820, 40.7680),
                           (-73.9800, 40.7835), (-73.9650, 40.8050), (-73.9500, 40.8250),
                           (-73.9390, 40.8430), (-73.9270, 40.8600), (-73.9180, 40.8700),
                           (-73.9050, 40.8850), (-73.8990, 40.9030)]),
    # Bronx
    ("Cross Bronx Expwy", "black", [(-73.9420, 40.8490), (-73.9290, 40.8460), (-73.9050, 40.8440),
                                    (-73.8820, 40.8380), (-73.8600, 40.8340), (-73.8350, 40.8310),
                                    (-73.8180, 40.8250), (-73.7950, 40.8100)]),
    ("Major Deegan", "black", [(-73.9290, 40.8000), (-73.9300, 40.8150), (-73.9290, 40.8300),
                               (-73.9240, 40.8450), (-73.9120, 40.8620), (-73.8970, 40.8800),
                               (-73.8860, 40.9030)]),
    ("Bruckner Blvd", "green", [(-73.9220, 40.8050), (-73.9000, 40.8100), (-73.8800, 40.8170),
                                (-73.8550, 40.8260), (-73.8300, 40.8280)]),
    # Queens
    ("Long Island Expwy", "black", [(-73.9520, 40.7440), (-73.9300, 40.7400), (-73.9050, 40.7380),
                                    (-73.8750, 40.7350), (-73.8500, 40.7360), (-73.8200, 40.7390),
                                    (-73.7800, 40.7430), (-73.7400, 40.7520), (-73.7050, 40.7600)]),
    ("Grand Central Pkwy", "blue", [(-73.9180, 40.7790), (-73.9000, 40.7700), (-73.8700, 40.7680),
                                    (-73.8500, 40.7550), (-73.8380, 40.7350), (-73.8100, 40.7200),
                                    (-73.7700, 40.7280), (-73.7400, 40.7400), (-73.7100, 40.7500)]),
    ("Van Wyck Expwy", "black", [(-73.8300, 40.8010), (-73.8300, 40.7800), (-73.8350, 40.7500),
                                 (-73.8300, 40.7100), (-73.8180, 40.6900), (-73.8050, 40.6700),
                                 (-73.7950, 40.6550)]),
    # Brooklyn
    ("BQE", "black", [(-73.9990, 40.6750), (-73.9970, 40.6900), (-73.9930, 40.7000),
                      (-73.9800, 40.7020), (-73.9600, 40.7050), (-73.9500, 40.7120),
                      (-73.9400, 40.7230), (-73.9300, 40.7330), (-73.9150, 40.7470),
                      (-73.9050, 40.7600), (-73.9000, 40.7700)]),
    ("Gowanus Expwy", "black", [(-73.9990, 40.6750), (-74.0150, 40.6500), (-74.0300, 40.6250),
                                (-74.0330, 40.6110)]),
    ("Belt Pkwy", "blue", [(-74.0330, 40.6110), (-74.0200, 40.5950), (-74.0000, 40.5880),
                           (-73.9850, 40.5830), (-73.9600, 40.5830), (-73.9300, 40.5870),
                           (-73.9150, 40.6000), (-73.8950, 40.6250), (-73.8800, 40.6380),
                           (-73.8600, 40.6530), (-73.8300, 40.6650), (-73.7900, 40.6650),
                           (-73.7400, 40.6650)]),
    ("Ocean Pkwy", "blue", [(-73.9720, 40.6520), (-73.9720, 40.6200), (-73.9690, 40.5800)]),
    ("Flatbush Ave", "green", [(-73.9840, 40.6930), (-73.9760, 40.6820), (-73.9690, 40.6730),
                               (-73.9600, 40.6500), (-73.9450, 40.6300), (-73.9250, 40.6150),
                               (-73.9050, 40.5950), (-73.8850, 40.5750)]),
    ("Atlantic Ave", "green", [(-73.9960, 40.6900), (-73.9750, 40.6840), (-73.9400, 40.6790),
                               (-73.9000, 40.6780), (-73.8700, 40.6800), (-73.8400, 40.6880),
                               (-73.8100, 40.6970)]),
    # Staten Island
    ("Staten Island Expwy", "black", [(-74.1950, 40.6350), (-74.1700, 40.6150), (-74.1400, 40.6100),
                                      (-74.1100, 40.6100), (-74.0800, 40.6050), (-74.0560, 40.6040)]),
    ("West Shore Expwy", "black", [(-74.1950, 40.6350), (-74.1900, 40.5900), (-74.2050, 40.5500),
                                   (-74.2400, 40.5100)]),
    ("Hylan Blvd", "green", [(-74.0650, 40.6100), (-74.0900, 40.5900), (-74.1200, 40.5650),
                             (-74.1500, 40.5450), (-74.1900, 40.5250), (-74.2400, 40.5050)]),
]

# Ferry routes: groomed lanes across the ice (level "ferry"). Waypoints stay on the water.
WALL_ST = (-74.0055, 40.7030)    # Pier 11
E34 = (-73.9700, 40.7440)
ST_GEORGE = (-74.0730, 40.6437)
TRAILS += [
    ("Staten Island Ferry", "ferry", [ST_GEORGE, (-74.0560, 40.6650), (-74.0350, 40.6870),
                                      (-74.0130, 40.7010)]),
    ("St. George Ferry", "ferry", [ST_GEORGE, (-74.0500, 40.6700), (-74.0300, 40.6950),
                                   (-74.0200, 40.7120), (-74.0170, 40.7300), (-74.0130, 40.7500),
                                   (-74.0060, 40.7610)]),
    ("South Brooklyn Ferry", "ferry", [(-74.0365, 40.6355), (-74.0300, 40.6600), (-74.0160, 40.6800),
                                       (-74.0150, 40.6950), WALL_ST]),
    ("Rockaway Ferry", "ferry", [WALL_ST, (-74.0200, 40.6900), (-74.0330, 40.6600),
                                 (-74.0420, 40.6100), (-74.0300, 40.5800), (-73.9800, 40.5600),
                                 (-73.9300, 40.5680), (-73.8900, 40.5880), (-73.8600, 40.5880),
                                 (-73.8340, 40.5850)]),
    ("East River Ferry", "ferry", [WALL_ST, (-73.9920, 40.7040), (-73.9750, 40.7080),
                                   (-73.9680, 40.7200), (-73.9620, 40.7310), (-73.9620, 40.7420), E34]),
    ("Astoria Ferry", "ferry", [E34, (-73.9570, 40.7560), (-73.9450, 40.7740), (-73.9330, 40.7770)]),
    ("Soundview Ferry", "ferry", [(-73.9450, 40.7740), (-73.9270, 40.7830), (-73.9050, 40.7920),
                                  (-73.8800, 40.8000), (-73.8580, 40.8030)]),
]


PARKS = [
    ("Central Park", [(-73.9819, 40.7681), (-73.9730, 40.7644),
                      (-73.9496, 40.7968), (-73.9581, 40.8006)]),
    ("Prospect Park", [(-73.9772, 40.6720), (-73.9690, 40.6745), (-73.9620, 40.6640),
                       (-73.9620, 40.6530), (-73.9720, 40.6510), (-73.9800, 40.6610)]),
    ("Flushing Meadows", [(-73.8520, 40.7600), (-73.8370, 40.7590), (-73.8300, 40.7400),
                          (-73.8330, 40.7230), (-73.8450, 40.7250), (-73.8500, 40.7450)]),
    ("Van Cortlandt Park", [(-73.9000, 40.9040), (-73.8770, 40.9030), (-73.8730, 40.8870),
                            (-73.8880, 40.8840), (-73.9020, 40.8900)]),
]

AIRPORTS = [
    ("JFK", [(-73.8220, 40.6620), (-73.7700, 40.6650), (-73.7450, 40.6470),
             (-73.7800, 40.6280), (-73.8150, 40.6380)]),
    ("LaGuardia", [(-73.8900, 40.7760), (-73.8620, 40.7800),
                   (-73.8550, 40.7690), (-73.8780, 40.7660)]),
]

ITEMS = [  # fixed pickups, on top of the random ones
    ("fuel", "LaGuardia fuel", (-73.8720, 40.7720)),
    ("fuel", "JFK fuel", (-73.7850, 40.6480)),
    ("fuel", "Hunts Point fuel", (-73.8800, 40.8090)),
    ("fuel", "Staten Island Mall fuel", (-74.1680, 40.5830)),
    ("fuel", "Bay Ridge fuel", (-74.0280, 40.6250)),
    # Food spots carry a 4th value: the sprite in assets/food/<icon>.svg.
    ("food", "Arthur Avenue", (-73.8870, 40.8550), "cannoli"),
    ("food", "Flushing Main St", (-73.8300, 40.7590), "dumplings"),
    ("food", "Katz's Deli", (-73.9874, 40.7223), "pastrami"),
    ("food", "Brighton Beach", (-73.9580, 40.5775), "hot-dog"),
    ("food", "Staten Island pizza", (-74.0770, 40.6260), "pizza"),
]


def ring_area(r):
    a = 0.0
    for i in range(len(r)):
        x1, y1 = r[i - 1]
        x2, y2 = r[i]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


def dp(points, eps):
    """Douglas-Peucker on an open polyline."""
    if len(points) < 3:
        return points[:]
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-12
        best, idx = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / L
            if d > best:
                best, idx = d, i
        if idx != -1 and best > eps:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(points, keep) if k]


def simplify_ring(ring, eps):
    ring = ring[:-1] if ring[0] == ring[-1] else ring[:]
    # Split at the point farthest from the first so DP works on a closed ring.
    x0, y0 = ring[0]
    far = max(range(len(ring)), key=lambda i: (ring[i][0] - x0) ** 2 + (ring[i][1] - y0) ** 2)
    left = dp(ring[: far + 1], eps)
    right = dp(ring[far:] + [ring[0]], eps)
    return left[:-1] + right[:-1]


def eps_for(ring, target):
    lo, hi = 0.0, 2000.0
    for _ in range(40):
        mid = (lo + hi) / 2
        if len(simplify_ring(ring, mid)) > target:
            lo = mid
        else:
            hi = mid
    return hi


def main():
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else "assets/map/nyc.json"
    gj = json.load(open(src))

    raw = {}
    for f in gj["features"]:
        bid, _ = BOROUGHS[f["properties"]["BoroName"]]
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        raw[bid] = [p[0] for p in polys]  # outer rings only

    # Equirectangular projection, north up, fit into the square with a margin.
    lons = [x for rs in raw.values() for r in rs for x, _ in r]
    lats = [y for rs in raw.values() for r in rs for _, y in r]
    lon0, lon1, lat0, lat1 = min(lons), max(lons), min(lats), max(lats)
    kx = math.cos(math.radians((lat0 + lat1) / 2))
    span = max((lon1 - lon0) * kx, lat1 - lat0)
    inner = WORLD * (1 - 2 * MARGIN)
    s = inner / span
    offx = (WORLD - (lon1 - lon0) * kx * s) / 2
    offy = (WORLD - (lat1 - lat0) * s) / 2

    def P(lon, lat):
        return [round(offx + (lon - lon0) * kx * s), round(offy + (lat1 - lat) * s)]

    def Pts(ll):
        return [P(*p) for p in ll]

    boroughs = []
    for bid in ORDER:
        rings = sorted(([P(lon, lat) for lon, lat in r] for r in raw[bid]),
                       key=ring_area, reverse=True)
        biggest = ring_area(rings[0])
        eps = eps_for(rings[0], MAIN_POINTS)
        polys = []
        for r in rings:
            if ring_area(r) < biggest * MIN_PIECE:
                break
            sr = simplify_ring(r, eps)
            if len(sr) >= 4:
                polys.append(sr)
        main_poly = polys[0]
        cx = round(sum(p[0] for p in main_poly) / len(main_poly))
        cy = round(sum(p[1] for p in main_poly) / len(main_poly))
        gname, gll, gicon = GOALS[bid]
        gx, gy = P(*gll)
        boroughs.append({
            "id": bid,
            "name": NAMES[bid],
            "color": BOROUGHS[[k for k, v in BOROUGHS.items() if v[0] == bid][0]][1],
            "polys": polys,
            "label": {"x": cx, "y": cy},
            "goal": {"name": gname, "x": gx, "y": gy, "r": GOAL_R, "icon": gicon},
        })

    trails = [{"name": n, "level": lvl, "width": TRAIL_WIDTH, "points": Pts(ll)}
              for n, lvl, ll in TRAILS]

    sx, sy = P(*START[1])
    data = {
        "version": 1,
        "name": "Five Boroughs (frozen)",
        "notes": "World pixels, origin top-left, north up (north = uphill). "
                 "Anything not inside a borough polygon is frozen water (drivable, slippery).",
        "source": "NYC Dept. of City Planning borough boundaries (shoreline-clipped), simplified",
        "width": WORLD,
        "height": WORLD,
        "start": {"name": START[0], "x": sx, "y": sy, "r": START_R, "icon": START[2]},
        "boroughs": boroughs,
        "trails": trails,
        "bridges": [{"name": n, "points": Pts(ll)} for n, ll in BRIDGES],
        "parks": [{"name": n, "poly": Pts(ll)} for n, ll in PARKS],
        "airports": [{"name": n, "poly": Pts(ll)} for n, ll in AIRPORTS],
        "items": [{"type": it[0], "name": it[1], "x": P(*it[2])[0], "y": P(*it[2])[1],
                   **({"icon": it[3]} if len(it) > 3 else {})} for it in ITEMS],
    }

    with open(out, "w") as fh:
        # Indented, but each [x,y] point on one line, so diffs stay readable.
        text = json.dumps(data, indent=2)
        text = re.sub(r"\[\s+(-?\d+),\s+(-?\d+)\s+\]", r"[\1, \2]", text)
        fh.write(text + "\n")
    # The same data as a script, so the game also runs from file:// (fetch() is blocked there).
    with open(os.path.splitext(out)[0] + ".js", "w") as fh:
        fh.write("// Generated by tools/build_map.py from the .json next to it. Don't edit.\n")
        fh.write("window.NYC_MAP = " + json.dumps(data, separators=(",", ":")) + ";\n")
    for b in boroughs:
        print(b["id"], [len(p) for p in b["polys"]])


if __name__ == "__main__":
    main()
