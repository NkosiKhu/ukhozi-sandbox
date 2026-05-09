# Progress Log

## Road mesh rethink

- Replaced the original cuboid-first road generation with a graph-driven surface approach.
- Roads are now formed as flat stitched polygons in XY/XZ first, then lifted and extruded downward.
- The key fix during this phase was correcting strip endpoint ordering; that removed the visible mid-segment kink.

## Interactive tuning

- Added runtime controls for road width, lift, depth, and intersection inset.
- Flattened the terrain and made the ground plane slightly transparent to simplify inspection.
- Added temporary debug coloring and vertex markers to inspect road topology, then removed those once the segment twist bug was confirmed and fixed.

## Raster and building pipeline

- Split the road logic into a reusable footprint pass so the same road polygons can drive both 3D rendering and top-down occupancy work.
- Added a raster world, deterministic seeded building placement, and a minimap/debug path.
- Initial road avoidance used a naive distance-to-road field.

## Profiling result

- The distance field was replaced with a dilated blocked-road mask, which is a better fit for the actual placement rule.
- Added processing visibility and then moved the heavy world-generation stages into a web worker.
- Current measured timings from the worker:
  - `projector`: `1.4 ms`
  - `roadFootprint`: `16.5 ms`
  - `rasterCreate`: `0.0 ms`
  - `rasterizeRoads`: `15.9 ms`
  - `roadDilation`: `18.1 ms`
  - `buildingPlan`: `47892.1 ms`
  - total: `47944.4 ms`
- Dataset size at this checkpoint:
  - `3176` road features
  - `9780` road polygons
  - raster `2382 x 895` = `2,131,890` cells
  - `339,864` candidate centers
  - `29,522` accepted buildings

## Current conclusion

- The bottleneck is not road rasterization.
- The bottleneck is the building center pass, specifically the spacing check against previously accepted centers.
- Next optimization work should focus on reducing or accelerating center-to-center proximity tests.

## Worker checkpoint

- Moved the heavy world-generation passes onto a web worker so the browser main thread can stay responsive.
- Switched regeneration from live slider drag to an explicit `Apply` step to avoid overlapping long runs.
- Console timing now confirms the remaining hot path is the building placement spacing logic rather than raster setup.

## Building focus refinement

- Added a post-pass that filters accepted buildings by distance to roads so the city mass stays clustered around the road network rather than filling far-away open space.
- The first version used a `500 m` cutoff, then this was tightened to `100 m`.
- The road-nearness filter is applied after the normal blocked-road and center-spacing checks.
- Worker logging was extended so we can distinguish:
  - accepted buildings before the road-distance limit
  - rendered buildings after the road-distance limit

## Drone scouting prototype

- Added the first aerial-drone simulation layer.
- The drone is currently represented as a sphere following a deterministic sweep path derived from the bounding box of generated buildings.
- The sweep path is a simple lawnmower/zigzag pattern over the occupied area, padded slightly and flown at a fixed altitude.
- Waypoints and the path are rendered in 3D so the flight plan is visible in the scene.

## Drone sensing pipeline

- Added a dedicated drone camera and timed image capture loop.
- The drone now captures scene images every `5` seconds from its own viewpoint.
- Captured frames are converted into browser-displayable images and stored through a React context layer for UI separation.
- A horizontal gallery was added along the bottom of the screen so captured images can be reviewed as the drone flies.

## Current drone parameters

- Sweep altitude: `200 m`
- Lane spacing: `20 m`
- Margin around building bounds: `30 m`
- Drone speed was increased from `45 m/s` to `180 m/s`

## Current state summary

- Road generation is stable enough for further systems work.
- Rasterization and road dilation are not the main performance problem.
- The dominant world-generation bottleneck remains the building spacing pass.
- The drone prototype is now good enough to support the next stage: obstacle placement, captured-image review, and later image classification / synthetic LIDAR experiments.

## Simulation architecture shift

- Logged a dedicated `simulation_plan.md` to capture the move toward a simulation-first structure.
- Phase 1 introduced explicit agent and sensor abstractions, with the quadcopter owning a camera sensor and supporting either:
  - a mocked sweep path from building bounds
  - or a client-provided waypoint list
- Phase 2 moved the quadcopter movement and camera capture cadence into a fixed-step simulation world running in the worker.

## Fixed-step simulation checkpoint

- Added a lightweight `SimulationWorld` with a `500 ms` authoritative tick.
- The worker now owns:
  - quadcopter state
  - waypoint following
  - world time
  - camera capture scheduling
- The main thread now owns:
  - rendering world geometry
  - rendering agent visuals
  - fulfilling capture requests into actual images
- This means the render loop no longer drives the drone’s motion directly.

## Codebase cleanup

- Removed the old ad hoc `src/drone/*` prototype modules.
- Moved the still-relevant pieces into clearer homes:
  - flight planning into `src/simulation/flightPlan.ts`
  - quadcopter visuals into `src/render/quadcopterRender.ts`
  - snapshot typing into `src/sensors/types.ts`
- This leaves the codebase closer to the intended game/simulation-oriented structure.

## Internal command and event scaffolding

- Added an internal `SimulationCommand` model for inbound control:
  - `spawn_agent`
  - `set_waypoints`
  - `set_sensor_orientation`
- Added an internal simulation event bus for outbound state:
  - `simulation_ready`
  - `agent_spawned`
  - `agent_tick`
  - `sensor_capture`
  - `error`
- Added a transport-free bridge scaffold so the sim can receive commands through one sink and emit events onto one bus before websocket work begins.
- Refactored the simulation world so `applyCommand(...)` now lives alongside authoritative state and tick progression in `src/simulation/world.ts`.
