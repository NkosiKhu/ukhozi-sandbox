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
