# AGENT

This file records the current simulation contracts, assumptions, and implementation conventions for agents and sensors.

## Current Scope

- The simulation is authoritative in the web worker.
- The main thread renders the scene and fulfills camera captures.
- The active visible scenario is still one fixed-wing aircraft orbiting with one camera sensor.
- The runtime plumbing now supports multiple agents and multiple sensors per agent.
- LiDAR is not instantiated yet, but the shared sensor model has been prepared for it.

## Authoritative Runtime

- `src/simulation/world.ts` is the authoritative simulation container.
- Modality-specific behavior lives under `src/simulation/modalities/*`.
- The worker owns:
  - world time
  - agent state progression
  - sensor scheduling
  - command application
- The browser owns:
  - rendering
  - camera image fulfillment
  - debug visualization

## External Command Contract

### `spawn_agent`

- Accepts:
  - `agentId?`
  - `modality`
  - `start`
  - optional speed / heading / pitch / roll
  - optional waypoints
  - `sensors: SensorManifest[]`

### `set_waypoints`

- Applies only to `quadcopter`.

### `set_sensor_orientation`

- Applies per sensor:
  - `agentId`
  - `sensorId`
  - `panDeg`
  - `tiltDeg`

### `set_fixed_wing_controls`

- Applies persistent:
  - `aileron`
  - `elevator`
  - `rudder`
  - `throttle`

## Event Contract

### `simulation_ready`

- Sent once the world is ready.
- Includes `worldTimeMs`.
- Includes `suggestedSpawn` when available.

### `agent_spawned`

- Includes:
  - `worldTimeMs`
  - `agentId`
  - `modality`
  - accepted `sensors[]` manifest

### `agent_tick`

- Includes:
  - `worldTimeMs`
  - `agents[]`
- Each agent snapshot is intended to stay lightweight:
  - `id`
  - `modality`
  - `position`
  - `forward`
  - `orientation`
  - `speed`

### `sensor_capture`

- Sent only when a sensor actually captures.
- Includes:
  - `worldTimeMs`
  - `agentId`
  - `sensorId`
  - `sensorType`
  - current sensor orientation
  - type-specific payload

## Sensor Manifest Contract

Each sensor manifest currently includes:

- `sensorId`
- `type`
- `mount`
- `offset`
- `orientation`
- `captureIntervalMs`
- type-specific `config`

Rules:

- `sensorId` must be unique per agent.
- Multiple sensors may share the same `mount`.
- For `fixed_wing`, we currently allow at most:
  - one `camera`
  - one `lidar`

## Body Frame Convention

Mount offsets are defined in the agent body frame:

- `offset.x` = forward
- `offset.y` = right
- `offset.z` = up

Units are metres.

## Orientation Convention

Sensor orientation is relative to the agent body frame.

- positive `panDeg` turns right around local up
- negative `tiltDeg` points down around local right

This is the user-facing contract and must remain consistent across:

- worker simulation
- browser sensor rendering
- orchestrator targeting math

## Shared Pose Resolver

`src/sensors/poseResolver.ts` is the canonical transform path for sensor pose.

It is responsible for:

- deriving body basis from heading / pitch / roll
- applying body-frame mount offset
- applying pan around local up
- applying tilt around the sensor's right axis after pan

Camera and future LiDAR work should both use this same convention.

## Timing Assumptions

- Simulation tick is currently `500 ms`.
- Camera capture interval is currently `1000 ms` in the active scenario.
- `sensor_capture.worldTimeMs` is authoritative simulation time.
- Camera image payloads still carry a browser wall-clock `timestampMs` as image metadata only.

## Known Current Limitations

- `agent_tick` still contains `captureRequests` internally in the app path; this should not be relied on as the long-term external contract.
- The orchestrator currently mirrors targeting math in Python rather than sharing executable code with the browser.
- LiDAR debug visualization has not been designed or implemented yet.
- The current orbiting camera-targeting loop is not phase-locked to every simulation tick, so targeting may still be limited by command cadence.

## Implementation Guidance

- Keep modality-specific behavior modular, but keep the world authoritative.
- Do not introduce separate competing agent models outside the simulation runtime.
- Do not duplicate sensor frame math in new code paths unless it matches the documented contract exactly.
- During normal frontend iteration, do not run full Vite production builds for every small change.
  - Prefer no explicit build step and rely on the dev server for runtime feedback.
  - If a check is needed, prefer `tsc` / type-checking only.
- If a new sensor type is added, plug it into:
  - the generic sensor manifest
  - per-sensor scheduling
  - the shared pose resolver
  - `sensor_capture`
