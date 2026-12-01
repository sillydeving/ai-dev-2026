.PHONY: open serve proto mapproto map sprites

# Open the game directly in the default browser
open:
	open index.html

# Serve over http://localhost:8000 and open it in the browser
serve:
	(sleep 1 && open http://localhost:8000) &
	python3 -m http.server 8000

# Serve and open the gameplay prototype (it loads assets/map/nyc.json, so it needs a server)
proto:
	(sleep 1 && open http://localhost:8000/prototype/) &
	python3 -m http.server 8000

# Serve and open the map prototype (it loads assets/map/nyc.json, so it needs a server)
mapproto:
	(sleep 1 && open http://localhost:8000/mapprototype/) &
	python3 -m http.server 8000

# Rebuild assets/map/nyc.json from NYC borough boundaries (downloads the source GeoJSON)
BOROUGHS_URL = https://raw.githubusercontent.com/dwillis/nyc-maps/master/boroughs.geojson
map:
	curl -sL -o /tmp/nyc-boroughs.geojson $(BOROUGHS_URL)
	python3 -I tools/build_map.py /tmp/nyc-boroughs.geojson assets/map/nyc.json

# Regenerate the snowmobile (12 headings) and yeti sprites in assets/sprites/
sprites:
	python3 -I tools/build_sprites.py
