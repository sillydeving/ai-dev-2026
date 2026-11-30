# aidev-game

Browser game project. Static files only: no login, API key, or package install.

## Open it
Double-click `index.html`, or run `open index.html` (macOS).
Optional local server: `python3 -m http.server 8000`, then visit http://localhost:8000.

## Files
- `index.html`: page shell (status line, board area, Restart button)
- `style.css`: styles
- `main.js`: game code (empty stub)

## Make targets
- `make open`: open `index.html` in your default browser
- `make serve`: start a local server on port 8000 and open http://localhost:8000 (Ctrl+C to stop)
- `make proto`: open the prototype sandbox (`prototype/index.html`), separate from the real game

## Game assets
Maps and other assets: [AI Dev NYC Game Night: Map Asset Library](https://community.deeplearning.ai/t/ai-dev-nyc-game-night-map-asset-library/896660)

## Game concept
A SkiFree-style game: you drive a skimobile across a snowed-in New York City and must visit all five boroughs.

**Goal:** Start in Manhattan, visit all five boroughs in any order, then get back to Manhattan to win.

- **Base map (fixed):** `assets/01 NYC Maps/01-five-boroughs` (SVG for the art, JSON for borough shapes and positions, both in that folder's zip). It's the same every run. Boroughs: Staten Island, Manhattan, The Bronx, Queens, Brooklyn.
- **View and movement:** free steering on a large map that scrolls to follow the skimobile.
- **Controls:** arrow keys or WASD. Left/right steer, up throttles, down brakes, Space boosts.
- **Slopes:** north to south is downhill, so the Bronx is the top of the mountain. Heading south is fast and cheap on fuel. Heading north is uphill, so it's slow and burns more fuel.
- **Water:** the rivers and harbor are frozen, so you can drive anywhere, but the ice is slippery.
- **Visiting a borough:** drive into it. Visited boroughs are marked on the map and in the HUD.
- **Random elements (new layout each run):**
  - obstacles to dodge (NYC-flavored, e.g. taxis, potholes, hot-dog carts, pigeons)
  - fuel cans that refill fuel
  - food that refills hearts
  - jumps/ramps that give a speed boost
  - snow/ice patches that make steering drift
- **Hearts:** start with 3 (max 3). Each crash into an obstacle costs a heart; food restores one.
- **Fuel:** shown as a gauge of segments, one segment per boost. You start with 10 segments (10 boosts). Driving also drains fuel slowly, faster going uphill. Fuel cans refill it.
- **Boost:** press Space for a short burst of extra speed above normal top speed. Each boost costs one full fuel segment; with no fuel left, Space does nothing.
- **Yeti:** appears after a while and chases you. If it catches you, you lose instantly.
- **Lose:** run out of fuel, lose your last heart, or get caught by the yeti.
- **HUD:** hearts, segmented fuel gauge, boroughs visited (x/5), and a Restart button.

**Not decided yet (to tune while building):** when the yeti appears and how fast it is, how fast driving drains fuel, how much a fuel can refills, boost length and strength, how many of each random item, and what the obstacles look like.
