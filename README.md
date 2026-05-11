# Ukhozi

Worker-authoritative simulation for multi-agent aerial and ground vehicle experiments.

## Simulation Contract

Current agent modalities:

- `quadcopter`
- `fixed_wing`
- `agv`

Current command surface:

- `spawn_agent`
- `set_waypoints` for `quadcopter`
- `set_sensor_orientation`
- `set_fixed_wing_controls`
- `set_agv_controls`

Sensor mounts are named from the GLB empties relative to model origin:

- `fixed_wing`: `sensor_mount`
- `quadcopter`: `sensor_mount`
- `agv`: `front_left`, `front_right`, `back_left`, `back_right`

The browser uses the named mount node as the default offset, then applies any extra manifest `offset` on top.

## Fixed-Wing Controls

`set_fixed_wing_controls` is persistent until changed again.

- `aileron ∈ [-1, 1]`
- `elevator ∈ [-1, 1]`
- `rudder ∈ [-1, 1]`
- `throttle ∈ [-1, 1]`

Current defaults:

- fixed-wing speed is clamped to a worker-defined band, currently about `20..60 m/s`
- control inputs are clamped to `[-1, 1]`
- heading, pitch, roll, and speed are advanced kinematically every sim tick
- fixed-wing currently supports at most one camera and one lidar sensor

## Quadcopter Controls

Current quadcopter control is waypoint-based rather than stick-based.

- use `spawn_agent` with modality `quadcopter`
- use `set_waypoints` to provide a waypoint list in geo coordinates
- use `set_sensor_orientation` for per-sensor pan and tilt

Current defaults:

- quadcopter follows waypoints at a fixed configured speed
- when it reaches the final waypoint, it holds position
- quadcopter supports multiple sensors through the shared manifest contract
- the quadcopter render model loops its built-in animation continuously

## AGV Controls

`set_agv_controls` is persistent until changed again.

- `throttle ∈ [-1, 1]`
- `steering ∈ [-1, 1]`
- `brake ∈ {false, true}`

Current defaults:

- `throttle=1` requests about `+40 mph` (`17.88 m/s`)
- `throttle=-1` requests about `-10 mph` (`4.47 m/s`)
- reverse top speed is lower than forward top speed
- `brake=true` applies stronger deceleration until explicitly unset
- steering is turn-rate intent, not wheel-angle intent
- steering remains linear in input
- turn rate is clamped lower near zero speed so the AGV rotates slowly in place

Current kinematic assumptions:

- AGV motion is worker-authoritative and kinematic rather than rigid-body simulated
- speed approaches the requested throttle target with acceleration, coast deceleration, and brake deceleration rates
- switching from forward request to reverse request first decelerates to zero, then accelerates backward
- AGV follows its heading/body forward direction without a slip model
- phase-1 terrain following uses one center ground sample
- pitch and roll are reserved for terrain alignment rather than steering-induced lean

## Road Network

The simulation loads a real road network derived from OpenStreetMap via [OSMnx](https://osmnx.readthedocs.io/).

**What it contains**

The bundled network covers **Kingston, Jamaica** and includes the following OSM highway classes: `motorway`, `trunk`, `primary`, `secondary`, `tertiary`. Smaller road types (`residential`, `unclassified`) are excluded to keep the dataset focused on navigable through-routes. Each road segment is stored as a GeoJSON `LineString` in `public/roads.geojson` with a single property, `highway`, indicating its class.

**Regenerating the road data**

Run the extraction script from the repo root (requires `osmnx`):

```bash
pip install osmnx
python ukhozi/scripts/extract_roads.py
```

The script fetches the drive network for the configured place, reprojects it to EPSG:4326 (standard lon/lat), and writes `ukhozi/public/roads.geojson`. The console will print the number of segments written.

**Changing the location**

Edit the `place` variable at the top of `ukhozi/scripts/extract_roads.py`:

```python
place = "Kingston, Jamaica"   # change to any OSMnx-resolvable place name
```

Any place name that OSMnx can geocode (city, district, bounding polygon) is valid. After changing it, re-run the script to regenerate `roads.geojson` before starting the simulation.
