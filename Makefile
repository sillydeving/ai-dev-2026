.PHONY: open serve proto

# Open the game directly in the default browser
open:
	open index.html

# Serve over http://localhost:8000 and open it in the browser
serve:
	(sleep 1 && open http://localhost:8000) &
	python3 -m http.server 8000

# Open the prototype sandbox
proto:
	open prototype/index.html
