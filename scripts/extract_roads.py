import osmnx as ox
import json
from pathlib import Path

place = "Kingston, Jamaica"
filter_ = '["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified"]'

G = ox.graph_from_place(place, network_type="drive", custom_filter=filter_)
G = ox.projection.project_graph(G, to_crs="EPSG:4326")

nodes, edges = ox.graph_to_gdfs(G)

edges_out = []
for _, row in edges.iterrows():
    geom = row.geometry
    coords = list(geom.coords)  # (lon, lat) tuples
    edges_out.append({
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": [[c[0], c[1]] for c in coords]},
        "properties": {"highway": row.get("highway", "")}
    })

geojson = {"type": "FeatureCollection", "features": edges_out}

out = Path(__file__).parent.parent / "public" / "roads.geojson"
out.parent.mkdir(parents=True, exist_ok=True)
with open(out, "w") as f:
    json.dump(geojson, f)

print(f"Wrote {len(edges_out)} road segments to {out}")
