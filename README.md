# Maxicze's Interactive Maps

uMap-style interactive maps directly inside Foundry VTT (v13).

## Features

- **Maps sidebar tab** – list of maps; GM creates, duplicates, deletes, imports.
- **Open base maps like uMap**: OpenStreetMap (standard, DE, France, HOT), CyclOSM, ÖPNVKarte, OpenTopoMap, Esri Topo / Satellite / Street, CARTO Positron / Dark / Voyager, or your own tile URL.
- **Overlays**: Esri places & borders (hybrid satellite), CARTO labels, hillshade, Waymarked Trails (hiking, cycling), OpenRailwayMap, OpenSeaMap.
- **Start area**: mark a rectangle (or use the current view); the map always opens fitted to it – in the editor,
  in the web editor and on map scenes. The house button under the zoom buttons returns to it.
- **Your own image** (e.g. a fantasy map) with the same Google-Maps-style zoom and pan.
- **Layers tab**: layers with color, visibility, "hidden from players", order; the active layer has a quick-add bar (point, line, zone, rectangle, circle) and a "in a row" mode for drawing many objects.
- Faster adding: right-click → *add point here*, add a point straight from the place search, drag a journal / actor / scene from the sidebar onto the map.
- **Object tab**: name, description (with `@UUID` links), a short description shown on hover, color, icon, line width, fill,
  dashed, permanent label, move to another layer, duplicate, edit shape.
- **Attributes** (own tab): a *free text* field (e.g. *Under control* – type anything per object) or a *choice list*
  with coloured options (e.g. *Faction*: Camarilla / Anarchs / Sabbat – a ready-made Vampire preset is included).
  They show in the hover tooltip and popup. The *Filters* box on the map colours objects by a choice list and its
  legend filters values on and off; objects without a value turn grey (can be switched off).
  The GM picks the view the map opens with. Attributes and filters are seen by everyone.
- **Who sees what**, per object: an object can be limited to chosen characters or actor folders (subfolders included) –
  only players with Owner permission on one of them see it. Each attribute value of an object can be limited the
  same way; other players see *No data*. Pick characters from a list (also in the web editor) or drag them from the sidebar.
- Players don't get the Maps tab and can't open or edit maps – they see maps on scenes.
- A choice list can also show, while its filter is on, every layer that holds
  objects with a value, even layers that are switched off.
- **Preferences** (fold-out under *Filters*, for all maps, saved in your browser): hover names and descriptions
  while viewing and while editing (off while editing by default), and greying out objects without a value.
- Layers can be folded in the Layers tab (remembered per map).
- **Linked journals** for any point, line or zone – several per object: pick a journal from the list, drop one onto the
  Object tab, or drop it straight onto the object on the map. Clicking the object shows buttons that open them.
- **Scenes**:
  - *Scene with the map* – the scene shows the live map; everyone zooms and pans on their own, the GM can send players their view. Any scene can be linked to a map in its configuration.
  - *Snapshot to scene* – the current view is rendered to an image (with drawn objects) and becomes a new scene's background, so tokens, grid and fog work normally. Points linked to journals become map notes.
  - The *Map* tab lists the scenes made from the map; *Update* renders a snapshot scene again from the current map
    (same area and zoom) without deleting it – tokens, walls and lights stay, map notes are refreshed.
- **Routes along roads** (like uMap's routing): the *Route* tool draws a line that follows roads for car, bike
  or on foot (free FOSSGIS/OSRM service used by openstreetmap.org, no API key). Drag route points, right-click
  to remove, click the route to insert a via point; change the travel mode any time. Any drawn line can be
  *snapped to roads*, and a route can be detached into an ordinary line. Shows distance and travel time.
- **Measuring**: a ruler button on every map (players too), right-click → *measure from here*; length, area,
  perimeter and vertex count in the Object tab and in popups. Image maps can have their own scale (1 px = X km).
- **Elevation profile** for lines (open-meteo elevation data, or the altitudes stored in a GPX track) with
  ascent/descent; hover the chart to see the spot on the map.
- **Shape tools**: extend a line from either end, split, join, reverse, simplify, line ↔ area, cut a hole,
  separate multi-part objects. Line styles: width, opacity, solid / dashed / dotted / dash-dot / long dashes.
- **Import / export**: GeoJSON, `.umap` files exported from uMap, GPX and KML (import and export).
- **Web editor outside Foundry** (uMap-style page): `http://<your-foundry-address>/modules/interactive-maps/editor.html`.
  It is served by the Foundry server itself, so it works whenever the world is running. For now only users with the
  Gamemaster role can log in to it. It reads and writes the same data through Foundry's own socket,
  so every change shows up live in the game and the other way round. Links to `#<map id>` open a specific map.
  Buttons in the Maps sidebar tab and in the map window open it in a new browser tab.
- English and Polish.

## Libraries

- [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2-Clause)
- [Leaflet-Geoman Free](https://geoman.io) 2.20.8 (MIT)

Map tiles come from their providers; respect their usage policies and attributions.
