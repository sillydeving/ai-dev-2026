# aidev-game

**Current version: Snowmobile Rescue v0.2.0.** Drive a snowmobile, rescue stranded people for fuel, and don't run out. Hold Down to drift.

Browser game project. Static files only: no login, API key, or package install.

## Open it
Double-click `index.html`, or run `open index.html` (macOS).
Optional local server: `python3 -m http.server 8000`, then visit http://localhost:8000.

## Files
- `index.html`: the game page (canvas plus a controls line)
- `style.css`: styles
- `main.js`: game code: Snowmobile Rescue v0.2.0, the rescue loop from `prototype/`

## Make targets
- `make open`: open `index.html` in your default browser
- `make serve`: start a local server on port 8000 and open http://localhost:8000 (Ctrl+C to stop)
- `make proto`: serve and open the gameplay prototype (`prototype/`): the snowmobile rescue loop
- `make mapproto`: serve and open the map prototype (`mapprototype/`), which drives on the real NYC map
- `make map`: rebuild `assets/map/nyc.json` from NYC borough boundaries (`tools/build_map.py`)

## Map format (`assets/map/nyc.json`)
The fixed base map is one JSON file. It was traced from NYC Dept. of City Planning borough boundaries, simplified to about 70 points per borough, with tiny islands dropped.
- Coordinates are **world pixels**: origin at top-left, north is up (and uphill). The world is a square, `width` x `height` = 42000 x 42000.
- Anything not inside a borough polygon is ice. A band of impassable forest rings the world edge; the game adds it, so it isn't stored in the file.
- `start`: `{name, x, y, r, icon}`, the start/finish (Pier 60, Manhattan).
- `boroughs[]`: `{id, name, color, polys, label, goal}`.
  - `polys` is a list of polygons, each a list of `[x, y]` points. There's one per landmass, for example Queens plus the Rockaways.
  - `goal` is `{name, x, y, r, icon}`. Touch its landmark to visit the borough. `icon` names a cartoon sprite in `assets/landmarks/<icon>.svg`, drawn centered on (x, y) and `2r` (260 px) across; the sprite is the hit area. The goals are Times Square, Yankee Stadium, Unisphere, Coney Island and St. George Ferry Terminal.
- `trails[]`: `{name, level, width, points}`, major roads drawn as ski trails. `level` is `green` (avenue), `blue` (parkway), `black` (expressway) or `ferry` (a ferry route across the ice). `points` is a polyline.
- `bridges[]`: `{name, points}`, polylines that are visual only.
- `parks[]`, `airports[]`: `{name, poly}`.
- `items[]`: `{type: "fuel"|"food", name, x, y, icon?}`, fixed pickups added on top of the random ones. A food item's `icon` names a cartoon sprite in `assets/food/<icon>.svg`: pizza, bagel, hot-dog, pretzel, pastrami, dumplings, cannoli or black-and-white (the cookie).

Coordinates for goals, trails, bridges, parks, airports and items live as lon/lat in `tools/build_map.py`. Edit them there and run `make map`; don't hand-edit the JSON.

## Game assets
Maps and other assets: [AI Dev NYC Game Night: Map Asset Library](https://community.deeplearning.ai/t/ai-dev-nyc-game-night-map-asset-library/896660)

## Game concept
A SkiFree-style game: you drive a skimobile across a snowed-in New York City and must visit all five boroughs.

**Goal:** Start in Manhattan, visit all five boroughs in any order, then get back to Manhattan to win.

- **Base map (fixed):** `assets/map/nyc.json` (see "Map format" above), traced from real borough outlines. It's the same every run. Boroughs: Staten Island, Manhattan, The Bronx, Queens, Brooklyn.
- **Goals:** each borough has one goal spot (Times Square, Yankee Stadium, Unisphere, Coney Island, St. George Ferry Terminal). Start and finish are at Pier 60. Arrows on the screen edge point to unvisited goals, and to the finish once all five are done.
- **View and movement:** free steering on a large map that scrolls to follow the skimobile.
- **Controls:** arrow keys or WASD. Left/right steer, up throttles, hold down to drift (let go of a long drift for a free speed boost), Space boosts.
- **Slopes:** north to south is downhill, so the Bronx is the top of the mountain. Heading south is fast and cheap on fuel. Heading north is uphill, so it's slow and burns more fuel.
- **Look:** a ski-trail map inspired by NYC. Boroughs are groomed white snow runs, the water between them is ice, and dense forest rings the map edge.
- **Ice:** the rivers and harbor are frozen, so you can drive anywhere. On ice you turn slower and drift, and the skimobile slides instead of going where it points.
- **Trails:** major roads (West Side Hwy, FDR, Broadway, BQE, LIE, Belt Pkwy, and others) are groomed ski trails, colored green, blue or black like a trail map. They're narrow (160 px), so staying on one takes some steering. While you're on one, you grip like snow, even over ice, and your top speed is a little higher (+80).
- **Ferry lanes:** real NYC ferry routes (Staten Island Ferry, NYC Ferry's St. George, South Brooklyn, Rockaway, East River, Astoria and Soundview routes) are groomed lanes across the ice. They have pale-blue lanes, a teal edge and a dashed center line. They work like trails (grip and the speed bonus), so they're the fast, safe way across the water if you can stay on them.
- **Forest edge:** trees along the map edge are impassable. Hitting them bounces you back and costs most of your speed. There are no trees inside the boroughs.
- **Visiting a borough:** drive into its goal spot. Visited boroughs are marked on the map and in the HUD.
- **Random elements (new layout each run):**
  - obstacles to dodge (NYC-flavored, e.g. taxis, potholes, hot-dog carts, pigeons)
  - fuel cans that refill fuel
  - food that refills fuel to max (each food spot can be eaten once)
  - jumps/ramps that give a speed boost
  - snow/ice patches that make steering drift
- **Hearts:** start with 3 (max 3). Each crash into an obstacle costs a heart.
- **Fuel:** shown as a gauge of segments, one segment per boost. You start with 10 segments (10 boosts). Driving also drains fuel slowly, faster going uphill. Fuel cans refill it, and eating food fills it back to max.
- **Boost:** press Space for a short burst of extra speed above normal top speed. Each boost costs one full fuel segment; with no fuel left, Space does nothing.
- **Yeti:** appears after a while and chases you. If it catches you, you lose instantly.
- **Lose:** run out of fuel, lose your last heart, or get caught by the yeti.
- **HUD:** hearts, segmented fuel gauge, boroughs visited (x/5), and a Restart button.
  - Fuel is a fighting-game style bar of slanted segments. Each boost knocks a segment off, and it tumbles away. The bar turns red at 2 segments or fewer.
  - An objectives panel lists each landmark with its thumbnail, borough, direction and distance, and tags the nearest unvisited one. The last row, "Return to Pier 60", stays locked until all five are visited. A banner pops up when you visit a borough.

**Not decided yet (to tune while building):** when the yeti appears and how fast it is, how fast driving drains fuel, how much a fuel can refills, boost length and strength, how many of each random item, and what the obstacles look like.
