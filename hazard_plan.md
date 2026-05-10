Plan

  Here’s the full plan, phased so we can execute it incrementally without tangling world generation, simulation, render, and scoring.

  ## Phase 1: Objective Placement And Scene Validation

  Goal: generate all static objectives from the seed, return them from world generation, and render them in-scene so we can inspect placements.

  Scope:

  - command center placement
  - building hazards
      - fire
      - help
  - road hazards
      - debris
  - connectivity outage zones
  - static objective dataset emitted once from worker
  - simple render/debug visuals for validation

  World-generation structure:

  - keep src/worldWorker.ts as coordinator
  - add new world modules, likely:
      - src/world/objectives.ts
      - src/world/hazards.ts
      - src/world/commandCenter.ts
      - src/world/connectivityZones.ts
      - src/world/roadGraph.ts

  Use existing generation inputs:

  - realized building list from src/buildingPlan.ts
  - road footprint / road source geometry already available in worker
  - projector so we can emit both world coords and geo coords

  Outputs from Phase 1:

  - one static WorldObjectiveDataset
  - included in the worker done payload
  - stored in runtime once, not emitted every tick

  Suggested contents:

  - commandCenter
      - id
      - worldPosition
      - geoPosition
  - buildingHazards[]
      - id
      - type: fire | help
      - buildingId
      - stackLevel
      - worldPosition
      - geoPosition
      - radiusM
  - roadHazards[]
      - id
      - type: debris
      - worldPosition
      - geoPosition
      - radiusM
      - optional edge metadata if useful
  - connectivityZones[]
      - id
      - worldPosition
      - geoPosition
      - radiusM

  Generation rules:

  - everything seed-driven
  - command center chosen once per world
  - building hazards derived from realized stack data
  - fire
      - low chance per stack segment
      - can occur on lower blocks
  - help
      - chance only on top stack segment
      - can coexist with lower fire on same building
  - road debris
      - generated from lightweight road edge list
      - seeded walk or seeded edge sampling
      - placed at midpoint or sampled point along edge
  - connectivity zones
      - seeded placement
      - constrained to be meaningfully away from command center

  Constraints:

  - avoid obviously bad clustering
  - keep some minimum spacing if needed
  - ensure at least some debris lies on shortest-path corridors from command center toward important building hazards
  - keep all of this deterministic per seed

  Render in Phase 1:

  - render is only validation/view
  - add simple scene visuals, not final art requirements
  - likely:
      - fire: obvious placeholder marker or borrowed particle effect
      - help: simple topper marker or mesh
      - debris: simple placeholder mesh/marker
      - connectivity zone: translucent disc/ring
      - command center: marker/base mesh
  - keep render separate from generation
  - render consumes the objective dataset and places visuals at generated positions

  Validation targets:

  - objectives appear in correct places
  - fire can appear below top
  - help only appears at top
  - debris sits on roads
  - connectivity zones are visible and plausibly distributed
  - all objective positions are stable for a seed

  ## Phase 2: Objective Data Plumbing And Runtime Ownership

  Goal: make the objective dataset a first-class static world artifact available to simulation-adjacent systems.

  Scope:

  - define shared types for objective dataset
  - pass objective dataset from worker to scene/runtime
  - keep it resident in memory after generation
  - no scoring yet, just ownership and availability

  Structure:

  - static world data lives beside runtime, not inside ticking sim state
  - simulation remains authoritative for dynamic state
  - objective dataset is loaded once and referenced by:
      - render
      - future scoring engine
      - future route analysis if needed on main thread
      - orchestrator-facing utilities if needed

  Likely files:

  - src/world/objectives.ts
  - src/types.ts or a nearby shared type module for common shapes
  - small runtime holder if needed in app/scene layer

  ## Phase 3: Scoring Engine

  Goal: introduce a dedicated team scoring subsystem that consumes static objectives plus runtime events.

  Scope:

  - one shared score state for the whole orchestrator/team
  - mutable score state lives outside world generation and outside orchestrator
  - scoring engine subscribes to:
      - simulation snapshots/events
      - orchestrator claim messages

  Likely files:

  - src/scoring/engine.ts
  - src/scoring/state.ts
  - src/scoring/types.ts
  - src/scoring/proximity.ts
  - src/scoring/identification.ts
  - src/scoring/connectivity.ts
  - src/scoring/rules.ts

  Responsibilities:

  - track identified hazards
  - track grounded hazards
  - track serviced connectivity zones
  - award points
  - prevent duplicate scoring where needed

  Score model:

  - per team
  - optional record of which agent triggered what
  - no per-agent isolated scores for now

  ## Phase 4: Orchestrator Hazard Identification Claims

  Goal: let the orchestrator report “I detected something here” using lat/lng, and score that against real objectives.

  Protocol addition:

  - new claim message, something like:
      - hazard_identified
      - includes lat, lng
      - claimed type
      - maybe agentId
      - maybe timestamp / confidence later

  Scoring behavior:

  - if claim lands in the radius of a real hazard:
      - award identification points
  - if type is correct:
      - bonus
  - if zone is right but type is wrong:
      - reduced points
  - if no matching hazard:
      - no score

  Important:

  - objective dataset should already include geo coordinates from world generation
  - that avoids ad hoc reprojection during claim matching

  Likely files:

  - extend src/orchestrator/protocol.ts
  - maybe src/orchestrator/claims.ts
  - scoring consumes the parsed claims

  ## Phase 5: Ground Proximity Scoring

  Goal: award points when ground agents physically reach hazards, even without identification.

  Rules:

  - applies to:
      - debris
      - fire
      - help
  - does not apply to connectivity zones for now
  - smaller radius for debris
  - larger radius for building-based hazards

  Mechanics:

  - scoring engine watches live agent positions from sim outputs
  - when a ground robot enters hazard radius:
      - mark objective as grounded/reached
      - award points once
  - this is independent from identification scoring

  This means:

  - a team can get reach points without having identified first
  - identification and physical servicing can both contribute

  ## Phase 6: Connectivity Zone Scoring

  Goal: score comms restoration/coverage for low-connectivity zones via drone relay network.

  World side:

  - connectivity zones already exist from Phase 1

  Simulation/scoring side:

  - model relay as graph:
      - nodes = command center + drones
      - edge exists if two nodes are within relay-link distance
  - drones have:
      - local service radius
      - relay-link distance
  - heavier/slower drones can have larger relay-link distance
  - smaller/faster drones can have shorter relay-link distance

  Scoring rule:

  - a zone is served if:
      - there is a connected relay path from command center
      - and at least one connected node covers the zone by radius

  Keep it simple:

  - no hard cap on number of links per drone
  - just distance-based edges

  Possible later additions:

  - discovered/undiscovered outage zones
  - partial service
  - severity weighting

  ## Phase 7: Route Awareness And Corridor Debris Reinforcement

  Goal: shape the world so naive shortest-path plans are not always safe.

  Mechanics:

  - after command center and main hazards are placed:
      - compute naive shortest paths over lightweight road graph
      - choose some paths toward fire/help objectives
      - force at least one debris placement along those routes

  Why:

  - ensures direct routes contain risk
  - preserves exploration value
  - avoids relying on random coincidence

  This should remain a post-rule in world generation, not dynamic gameplay logic.

  ## Phase 8: Cleanup And Optional Refactor

  Goal: improve structure once the feature set is proven.

  Possible cleanup:

  - decide whether to move older top-level world modules into src/world/
  - separate debug render from final render for hazards
  - add better asset-backed hazard visuals
  - add chunking/LOD later if objective rendering becomes heavy

  ———

  ## Recommended File Structure Evolution

  Without large immediate reorg:

  src/
    worldWorker.ts
    buildingPlan.ts
    project.ts
    raster.ts
    roadFootprint.ts

    world/
      objectives.ts
      hazards.ts
      commandCenter.ts
      connectivityZones.ts
      roadGraph.ts

    scoring/
      engine.ts
      state.ts
      types.ts
      rules.ts
      proximity.ts
      identification.ts
      connectivity.ts

    orchestrator/
      protocol.ts
      claims.ts

    render/
      hazardRender.ts
      connectivityRender.ts

  Why this shape:

  - current world generation already lives mostly in top-level modules plus worldWorker.ts
  - we can add new objective-generation modules under src/world/ without disruptive moves
  - render remains a consumer of world output, not a generator
  - scoring remains separate from simulation runtime

  ———

  ## Phase 1 Deliverable

  When Phase 1 is done, we should be able to start the simulation and visually confirm:

  - command center appears
  - some buildings have fire markers
  - some rooftops have help markers
  - some road segments have debris markers
  - some outage zones appear
  - all placements are deterministic for the same seed
  - all objective data exists in one static dataset for later scoring and orchestrator matching

  ———

  ## Suggested Phase 1 Order

  1. Add objective types and worker payload shape.
  2. Add command center placement.
  3. Add building hazard generation from realized building stacks.
  4. Add lightweight road graph / edge list generation.
  5. Add road debris placement.
  6. Add connectivity zone placement.
  7. Add corridor-debris reinforcement along selected shortest paths.
  8. Add simple render markers for all objective types.
  9. Validate determinism and placement visually.

  This is ready to start on Phase 1.

