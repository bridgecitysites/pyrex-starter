# geo

The map files for the Workstation's globe, built by the control centre's `build_geo.py` (skills-library `projects/control-centre/geo/`) from its `raw/` sources, unchanged. Rebuild only when a source changes.

| File | Holds |
|---|---|
| `geo_world.json` | Every country (Natural Earth 110m via world-atlas 2.0.2) |
| `geo_na.json` | North America: countries, provinces and states, lakes, rivers (Natural Earth 50m via sane-topojson 4.0.0) |
| `geo_prov.json` | Saskatchewan: highways and towns (OpenStreetMap via OpenMapTiles tiles from OpenFreeMap, zoom 7) |
| `geo_city.json` | Saskatoon: streets, the river and the city boundary (OpenStreetMap via OpenFreeMap, zoom 13, and Nominatim) |

Credits: Natural Earth (public domain); © OpenStreetMap contributors, ODbL. The map shows this credit under it.
