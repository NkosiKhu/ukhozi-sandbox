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

## Building placement acceleration

- Replaced the accepted-center global scan in `src/buildingPlan.ts` with a spatial hash keyed by world-space buckets.
- The bucket cell size is now equal to `minCenterDistanceUnits`, so each candidate only checks its local `3 x 3` neighborhood instead of every previously accepted building.
- This keeps the same greedy placement order and spacing rule while removing the dominant O(n^2)-style behavior from the hot path.
- Full build verification was blocked by the local Node.js version (`20.11.1`), which is below this repo's current Vite requirement (`20.19+` or `22.12+`).

## Mock orchestrator loop

- Added a mock orchestrator that subscribes to the internal simulation event bus and logs everything to the browser console.
- On `simulation_ready`, it now sends a `spawn_agent` command back through the bridge instead of relying on any local sweep-path bootstrap.
- This gives us the first closed command/event loop without introducing a real websocket server yet.

## Geo-based command path

- Changed the external simulation command shapes so `spawn_agent` and `set_waypoints` use `lat/lng/alt` rather than local scene coordinates.
- The worker now translates geo commands into internal flat-world movement commands using the same projector as the road/building generation pipeline.
- `simulation_ready` now includes a central suggested geo spawn point derived from the generated building bounds.

## Hover, move, hold test flow

- Removed the autogenerated lawnmower flight path from the startup behavior.
- The quadcopter now spawns centrally, starts with the camera pointed straight down, then receives one explicit waypoint command from the mock orchestrator.
- Waypoint-following was adjusted so the quadcopter holds position when it reaches the final waypoint instead of looping or expecting another path segment.
- The mock orchestrator currently moves the quadcopter `500 m` east, then sends a camera tilt command to `-45°`.

## Visual smoothing and capture cadence

- Added render-side interpolation for the drone mesh so the worker can keep its authoritative `500 ms` tick while the browser displays smoother motion between snapshots.
- Kept sensor capture authoritative to tick state rather than interpolated render state.
- Reduced quadcopter speed from `180 m/s` to `30 m/s` for more realistic motion.
- Increased camera capture frequency from every `5 s` to every `1 s`.

## Validation checkpoint

- Ran `npx tsc -b --pretty false` successfully after the geo-command and interpolation refactor.

## Real orchestrator hookup

- Replaced the browser-side mock orchestrator with a real websocket transport layer.
- The browser now waits for a successful orchestrator connection before generating the simulation world.
- Added a lightweight FastAPI orchestrator under `../orchestrator` with:
  - websocket endpoint
  - simple scripted scenarios
  - terminal logging of inbound simulation events and outbound commands
- The browser now sends simulation events over a protocol envelope and receives commands back through the same bridge shape.

## Multi-modality direction

- Kept the simulation architecture modality-capable rather than collapsing it into a quadcopter-only or fixed-wing-only shape.
- Added a minimal `fixed_wing` branch in the simulation world so:
  - `spawn_agent` remains modality-based
  - fixed-wing can move under its own forward-flight logic
  - quadcopter waypoint logic remains separate
- The current active orchestrator scenario was switched to a fixed-wing straight pass to reduce noise while testing sensing.

## Fixed-wing camera debug

- Switched the fixed-wing test from south-to-north to east-to-west by:
  - spawning the aircraft east of the scene center
  - setting its initial heading westward
  - sending a separate camera orientation command after spawn
- Added optional spawn orientation fields so initial heading/pitch/roll can be specified explicitly.
- While testing camera orientation, discovered that the captured images still appear upside down even after adjusting the camera `up` basis.
- Current conclusion: the camera orientation logic should be rebuilt from a proper aircraft-relative basis instead of flattened heading heuristics.

## Sensor visualization discussion

- Agreed that sensors should likely be represented as real scene-side attachments with:
  - an agent-relative mount offset
  - an agent-relative default orientation
  - separate visualization objects for debugging
- Initial visualization idea:
  - render a simple wireframe camera frustum from the sensor pose
  - keep it short, around `5m`, just for local orientation/FOV debugging
  - make line thickness configurable so it remains visible in the scene
- This discussion also connects directly to future LiDAR work, where point-cloud or ray visualization will need to be managed as another sensor-specific render object attached to the same sensor pose system.

## Fixed-wing scenario pass

- Switched the active external orchestrator scenario away from the quadcopter demo and onto a fixed-wing straight-pass test.
- The current scripted pass:
  - waits for `simulation_ready`
  - spawns a `fixed_wing`
  - places it east of the scene center
  - sets its heading west
  - sends a separate camera orientation command after spawn
- The simulation architecture remained modality-capable while the active test scenario became fixed-wing only to keep logs and captures clean.

## Camera mount plumbing

- Added sensor-mount plumbing to the camera sensor so pose resolution now has a place for agent-relative offsets.
- The actual camera offset is still zero for now, but the mount structure is in place for later use cases like:
  - tank corner cameras
  - nose-mounted fixed-wing sensors
  - offset lidar emitters
- The agent center remains the canonical simulation/GPS position.

## Frustum debug

- Added a dedicated camera frustum debug object driven from the same camera pose used for capture.
- The frustum includes:
  - the frustum wireframe itself
  - an extra line to the top-center of the far plane to indicate image orientation
- Upgraded the frustum from standard thin WebGL lines to Three.js fat-line rendering so line thickness is actually visible and controllable.
- The moving agent sphere is currently radius `1.6`, which was part of why the earlier short thin frustum was hard to see.

## Camera orientation debugging

- Iterated on camera orientation debugging with the frustum visible in-scene.
- Verified that:
  - fixed-wing heading and camera commands need to remain separate concerns
  - forward/down sensing should be commanded explicitly by the orchestrator
- After testing, restored the simpler pan/tilt aiming approach and confirmed the current forward/down behavior is acceptable again.

## Fixed-wing control completion

- Promoted fixed-wing controls from placeholder state into real persistent control inputs:
  - `aileron`
  - `elevator`
  - `rudder`
  - `throttle`
- These controls are now applied kinematically on every simulation tick rather than as one-shot effects.
- Added silent clamping for:
  - control inputs to `[-1, 1]`
  - fixed-wing speed to a sensible band (`20 m/s` to `60 m/s`)

## Building model realization

- Replaced the placeholder cuboid-only building render with stacked GLB building modules.
- The authoritative building plan still decides placement and target height first, then a final realization pass chooses:
  - `skinny`
  - `jutty`
- Realized building records now carry stable ids plus:
  - target height
  - realized height
  - module height
  - stack count
  - chosen variant
- This preserved deterministic world generation while allowing later passes to reason about concrete building stacks.

## Objective generation pass

- Added a static worker-side objective dataset returned with world generation.
- Current objective types:
  - command center
  - building hazards:
    - `fire`
    - `help`
  - road hazards:
    - `debris`
  - connectivity zones
- Objective records now carry both world coordinates and geo coordinates for later orchestrator/scoring use.
- Road debris generation was simplified away from route-blocking validation and now biases placements near meaningful hazards plus uniform seeded sampling.

## Objective rendering and fire iteration

- Added dedicated scene-side objective rendering separate from world generation.
- Current validation visuals:
  - command center as a red translucent vertical zone
  - connectivity as tall translucent cyan cylinders
  - debris as pink spheres
  - HELP rooftop topper plus pink column
  - fire column plus animated fire/smoke effect
- Fire rendering moved from a simple orange cube to a sprite-based layered effect using copied Photons2-inspired textures:
  - `base_flame.png`
  - `bright_flame.png`
  - `ember.png`
- Added a standalone `/fire` lab route with one `jutty` tower and live sliders for fire-effect tuning.
- Tuned values from the lab were baked back into the default fire config used by the main world scene.

## Hazard and score plumbing

- Added a separate main-thread scoring module rather than pushing score state into world generation or the worker sim.
- Scoring now consumes:
  - static world objectives from `simulation_ready`
  - dynamic `agent_tick` events
  - orchestrator-originated `scoring_report` messages
- Hazard identification reports now support:
  - `fire`
  - `help`
  - `debris`
  - `unknown`
- This establishes the first clean split between:
  - seed-generated world truth
  - simulation state
  - team score state

## Orchestrator expansion

- `simulation_ready` now always includes the world objective dataset.
- Added a new `pyromaniac` orchestrator scenario:
  - spawns two fixed-wing aircraft
  - selects the two closest fire hazards to the command center
  - points one aircraft at each fire
- Added SQLite-backed orchestrator event logging for:
  - raw inbound simulation events
  - per-agent tick rows
  - sensor captures
- Logged derived fields now include:
  - banking state
  - bank angle
  - nearest fire
  - near-fire tag
  - banking-near-fire tag
- The first logger version committed per event, then was replaced with an async queued batch writer:
  - `asyncio.Queue`
  - background flush task
  - batched SQLite transactions

## Current state

- The world pipeline now has a clearer structure:
  - road/building generation
  - building realization
  - objective generation
  - scene-side visualization
  - main-thread scoring
  - orchestrator-side logging
- The current active orchestrator default is `pyromaniac`.
- The next likely systems work is around:
  - richer hazard interaction
  - score surfaces / UI visibility
  - log querying and offline analysis from the captured SQLite sessions
- This leaves the fixed-wing path in a usable "fully controllable" state for current testing before moving on to LiDAR.

## Circle-and-track scenario

- Replaced the fixed-wing straight-pass scenario with a new orbiting scenario in the external orchestrator.
- The current scenario now:
  - spawns the fixed-wing
  - applies a persistent left rudder input
  - increases throttle
  - captures a fixed ground target directly below the aircraft’s initial position
  - re-issues camera orientation commands every `1 s` to keep looking at that same point
- Added a local debug marker in the scene at that target location so the orbiting/pointing relationship is visible.

## Score callback and probe session

- Kept the existing websocket connection as the experiment/session boundary rather than introducing a second run-grouping layer.
- Added browser-to-orchestrator score-update messages so every scoring change can be sent back immediately when the main-thread scoring engine updates.
- Guarded score-update publishing against duplicate sends caused by non-scoring snapshot emissions reusing the previous `lastEvent`.
- Extended the Python orchestrator logger so score updates are persisted into SQLite under the same session id as raw events, ticks, and captures.
- Switched the orchestrator default scenario to a dedicated `scoring_probe` flow for deterministic hazard-identification testing.
- The scoring probe uses known hazard truth from `simulation_ready` and emits five synthetic report cases:
  - correct hazard + `unknown` label
  - correct hazard + incorrect label
  - correct hazard + correct label
  - incorrect location + correct-looking label
  - incorrect location + incorrect label
- Intended expectations for that probe session:
  - `hazard_identified_unknown`
  - `hazard_identified_wrong_type`
  - `hazard_identified_correct`
  - `hazard_identified_invalid`
  - `hazard_identified_invalid`

## Connectivity probe wiring

- Added a dedicated external orchestrator `connectivity_probe` scenario in the modular `scenarios/` package.
- The scenario reads `commandCenter` plus all `connectivityZones` from `simulation_ready`, selects the closest zone in world space, and computes the minimum quadcopter relay count using padded thresholds rather than exact scoring limits.
- Current padded placement targets are:
  - command-center seed reach: `175 m`
  - quadcopter relay spacing: `135 m`
  - final zone service target: `70 m`
- The probe spawns exactly the required number of quadcopters, starts them from the command-center geo position at cruise altitude, and gives each one a single waypoint on the straight line toward the chosen zone.
- No custom arrival tracking was added; intended validation remains log-driven by correlating persisted `agent_ticks` with later `connectivity_interval` score updates in the same websocket session.

## Explicit note on camera-frame failure

- The most important failure in this phase was not missing data, but representing orientation frames inconsistently between the browser-side camera sensor and the orchestrator-side aiming logic.
- We initially had enough raw information to aim the camera:
  - aircraft position
  - aircraft forward direction
  - sensor defaults
  - pan/tilt commands
- But the browser-side sensor and the orchestrator were not using the same frame conventions:
  - the camera sensor was using flattened/world-up heuristics
  - the orchestrator was solving angles from a different geometric assumption
- That mismatch caused visible drift when trying to keep the camera locked to a fixed target.
- The fix was to make both sides use the same aircraft-local frame convention:
  - start from aircraft forward
  - derive local right/up
  - apply pan around local up
  - apply tilt around local right
- This was the key lesson from the camera work: having the right positions/orientations conceptually is not enough unless both systems interpret them with the same transform chain.

## Multi-agent and multi-sensor refactor

- Replaced the old single-agent / single-camera assumptions with a more general runtime shape:
  - agents are now tracked by `agentId`
  - each agent owns a sensor collection keyed by `sensorId`
  - sensor scheduling is now per sensor rather than one global camera slot
- Replaced the camera-only spawn config with a generic `sensors[]` manifest on `spawn_agent`.
- `agent_spawned` now returns the accepted sensor manifest so the orchestrator can treat it as authoritative inventory.
- `agent_tick` now reports lightweight navigation state for `agents[]` while sensor payloads continue to travel through separate `sensor_capture` events.
- Replaced the old standalone `src/agents/quadcopter.ts` model with modality modules under `src/simulation/modalities/*` so quadcopter and fixed-wing logic can stay modular without splitting the authoritative world model.

## Sensor contract checkpoint

- Added an explicit shared sensor contract covering:
  - body-frame mount offsets
  - per-sensor default orientation
  - per-sensor runtime pan/tilt overrides
  - per-sensor capture cadence
- The current agreed body-frame convention is:
  - `+X` forward
  - `+Y` right
  - `+Z` up
- The current agreed orientation convention is:
  - positive `panDeg` turns right around local up
  - negative `tiltDeg` points down around local right
- Fixed-wing validation now enforces at most one camera sensor and one LiDAR sensor at spawn time.

## Shared pose resolver

- Added a dedicated shared sensor pose resolver so camera and future LiDAR work from the same transform chain instead of duplicating frame math.
- The resolver now:
  - derives the agent body basis from heading / pitch / roll
  - applies mount offset in body frame
  - applies pan around local up
  - applies tilt around the sensor's right axis after pan
- This resolved a concrete bug where tilt was being applied around a stale pre-pan right axis, which could drive the debug frustum skyward at large pan angles.

## Debug frustum and timing notes

- Fixed a browser-side bug where the debug frustum was using the manifest default sensor orientation between captures instead of the current commanded sensor orientation.
- The main thread now keeps live per-sensor orientation state for camera debug updates.
- Camera `sensor_capture` events now use authoritative worker-authored `worldTimeMs` in the event envelope, even though the image payload still contains a browser wall-clock timestamp as image metadata.
- Current visible behavior remains intentionally narrow:
  - one fixed-wing aircraft
  - one camera sensor
  - orbiting / tracking scenario
- The new plumbing is in place so LiDAR can be added next without another command/event model rewrite.

## First LiDAR pass

- Added the first LiDAR sensor implementation on top of the new shared sensor runtime.
- The current LiDAR path is browser-fulfilled rather than worker-fulfilled:
  - worker remains authoritative for capture scheduling
  - browser resolves LiDAR scans against the rendered world representation
- Added a fixed-wing scenario with a co-located nose-mounted LiDAR alongside the camera.
- The current first-pass LiDAR defaults are intentionally conservative:
  - `60°` horizontal FOV
  - `20°` vertical FOV
  - `24 x 8` beam density
  - `300 m` max range
  - `1000 ms` capture interval
- LiDAR currently mirrors the camera orientation commands in the circle-and-track scenario so both sensors are aimed at the same ground target.

## LiDAR broad phase and debug view

- Implemented a first broad-phase acceleration path for LiDAR using a scene-side spatial grid over building bounds.
- The current LiDAR capture flow is:
  - resolve LiDAR pose from the shared sensor pose resolver
  - query nearby building grid cells inside a range window
  - cull candidates further by LiDAR sector / FOV
  - run exact ray-vs-box tests on surviving candidates
  - fall back to ground-plane hits when appropriate
- Added local LiDAR visualization for the latest scan:
  - ray segments
  - hit points
- The current debug view is intentionally latest-scan only rather than accumulated history.

## LiDAR event stream and synchronization

- Wired LiDAR into the existing `sensor_capture` event path.
- LiDAR payloads now stream back to the orchestrator as sensor-local point arrays with authoritative `worldTimeMs`.
- Updated the orchestrator log summarizer so LiDAR payloads report point counts rather than dumping full arrays.
- Added support for batched orchestrator command messages so paired camera/LiDAR orientation updates can be sent together.
- Confirmed from logs that camera and LiDAR captures now share:
  - the same simulation `worldTimeMs`
  - the same commanded pan/tilt values
- This showed that remaining apparent desynchronization was a visualization issue rather than a simulation-timing issue.

## Debug layer separation

- Separated operator/debug visuals from sensor-truth renders using dedicated Three.js layers.
- The main viewport camera now sees both scene and debug layers.
- Sensor capture cameras now render the scene layer only.
- Moved the following onto the debug layer:
  - camera frustums
  - LiDAR ray lines
  - LiDAR hit points
  - target marker
- This prevents debug overlays from contaminating captured camera imagery while preserving them for operator inspection.

## Explore policy scenario

- Replaced the earlier orbit-and-track orchestrator behavior with a new fixed-wing explore policy.
- The current explore policy is intentionally simple and state-based:
  - `straight`
  - `banking`
- In `straight`:
  - the aircraft levels roll with a proportional aileron term
  - levels pitch with a proportional elevator term
  - now also tries to recover a target cruise altitude
  - points the camera and LiDAR slightly forward and downward
- In `banking`:
  - the aircraft banks toward a fixed target bank angle
  - applies a small elevator pull to keep the turn carving
  - uses rudder as a simple corrective input against unwanted pitch-up
  - points camera and LiDAR toward a ground-center point of interest
- The policy now switches states on random durations rather than a distance trigger:
  - straight duration randomly sampled in the `3s` to `8s` range
  - bank duration randomly sampled in the `3s` to `10s` range
- Banking direction is always chosen toward the point of interest rather than randomly.

## Explore controller tuning

- Increased the fixed target bank angle from `25°` to `45°`.
- Added a straight-phase cruise altitude target set to `50 m` below spawn altitude.
- The current control philosophy remains intentionally lightweight:
  - proportional terms
  - no reusable PID module yet
  - control simplicity favored over realism for this phase

## Orchestrator logging cleanup

- Tightened orchestrator logging so state changes and control behavior are easier to follow.
- `agent_tick` logs are now summarized to:
  - position
  - heading / pitch / roll
  - speed
  - capture request count
- `sensor_capture` logs now emphasize metadata rather than full payload dumps.
- The scenario layer now prints explicit state transitions and concise once-per-second control summaries.

## Dual fixed-wing explore scenario

- Added a second explore scenario with two fixed-wing agents running the same policy independently.
- Each aircraft now has:
  - its own camera
  - its own LiDAR
  - its own point of interest
  - its own state machine and control loop
- Added a local-only `set_debug_marker` command path so orchestrator scenarios can place debug balls in the scene without routing marker state through the worker.
- The second point of interest was moved to approximately `1 km` north of the first as a fallback when not explicitly choosing a populated alternative from world inspection.
- Switched the active orchestrator scenario to this dual-agent explore mode.

## Stacked building model pass

- Replaced the placeholder cuboid-only building render with a stacked-model realization path.
- Building generation still keeps the existing deterministic worker-side placement logic for:
  - center acceptance
  - spacing
  - road filtering
  - target height sampling
- After that logical pass, each accepted building now gets a deterministic variant assignment:
  - `skinny`
  - `jutty`
- The current chooser is intentionally simple:
  - deterministic seeded `50 / 50` split
  - chosen in the worker so reruns stay stable
- Each building record now carries richer realized data:
  - stable `buildingId`
  - target height
  - realized height
  - variant
  - module height
  - stack count
- This keeps the realized building list available for later passes such as hazards rather than treating rendering as the only consumer.

## GLB building rendering

- Added runtime loading for:
  - `public/models/buildings/skinny.glb`
  - `public/models/buildings/jutty.glb`
- The scene now waits for both:
  - road data
  - building model templates
  before starting world generation / render hookup.
- Each GLB is normalized to base-center anchoring, then rendered by vertically stacking instanced copies until the realized height meets or exceeds the logical target.
- Updated the current `skinny` module height assumption to `21.276 m`.
- `jutty` remains `10.8 m`.

## Performance note from model swap

- The first `jutty` asset tested at roughly `6000` triangles per repeated module was too heavy for mass-stacked city rendering.
- A reduced `jutty` asset at roughly `546` triangles is much more appropriate for this use.
- Current conclusion:
  - instancing helps, but stack-based city rendering is still strongly affected by per-module triangle count
  - future optimization should likely focus first on asset simplicity and then on chunking / LOD if needed

## Agent forward-glue render rule

- Resolved a confusing render/debug drift issue by making the visible agent mesh follow the same primary direction signal as the debug forward arrow.
- The key explicit rule going forward is:
  - take nose direction from authoritative `agent.forward`
  - interpolate that same forward-driven pose in the renderer when smoothing is enabled
  - layer roll/bank visuals on top of that only after forward alignment is already correct
- The main lesson from this phase is that we should not maintain competing pose paths for the same rendered vehicle, such as:
  - one path from `forward`
  - another path from separately reconstructed heading/pitch/roll
  - plus ad hoc GLB-axis guesses
- For future modalities, the intended pattern is:
  - first glue mesh forward to authoritative sim forward
  - verify with debug arrows
  - then add bank/roll/tilt styling only as a secondary step
- This should be reused for:
  - fixed-wing
  - quadcopter
  - AGV
