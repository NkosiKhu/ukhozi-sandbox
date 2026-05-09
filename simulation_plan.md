# Simulation Plan

## Direction

- Shift from a scene-first prototype to a simulation-first structure.
- Treat agents as first-class entities with lifecycle, pose, controls, and owned sensors.
- Treat rendering as a view over simulation state, not the owner of behavior.

## Core principles

- Sensors are their own components.
- Sensors belong to agents.
- Agent behavior is modality-specific.
- Simulation ticks should be deterministic and separate from rendering.
- Existing drone code should be treated as a quadcopter prototype and refactored into reusable pieces.

## Target structure

- `src/simulation/`
  - world/simulation types
  - spawn and agent assembly
  - shared simulation state
- `src/agents/`
  - modality-specific agent builders and movement logic
- `src/sensors/`
  - camera and LiDAR sensor components
- `src/render/` or scene bridge layer
  - sync simulation state into Three.js visuals

## Phase 1

- Define base `Agent` and `Sensor` abstractions.
- Adapt the current drone into a `quadcopter` agent.
- Convert the current capture logic into a `CameraSensor`.
- Keep waypoint following as the temporary quadcopter control mode.
- Allow the client to provide a quadcopter waypoint list directly.
- If no client waypoint list is provided, generate a mocked sweep path from building bounds as today.

## Quadcopter waypoint model

- Support two sources of waypoints:
  - `client_provided`
  - `mock_sweep_from_building_bounds`
- For this phase, waypoint following keeps the camera orientation fixed.
- Later, the client should be able to move camera pan/tilt independently while following waypoints.

## Phase 2

- Introduce a proper simulation tick loop.
- Move quadcopter movement fully into tick-driven simulation state.
- Move sensor cadence into sensor tick logic rather than scene timers.

## Phase 3

- Add fixed-wing constraints and speed envelope behavior.
- Add fixed-wing sensor mounting defaults and forward-flight assumptions.

## Phase 4

- Add ground agents with multi-sensor mounts.
- Add more explicit boundary and collision systems.

## Notes for current codebase

- Existing road/building world generation can remain as-is for now.
- Current drone path rendering is still useful, but it should become a render view over agent state.
- The current drone capture gallery is still valid and can remain behind React context while the simulation layer grows.
