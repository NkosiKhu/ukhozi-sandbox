import type { FeatureCollection } from 'geojson'
import { makeProjector } from './project'
import { buildRoadFootprint } from './roadFootprint'
import { createRasterWorld, dilateRoadMask, rasterizeRoads } from './raster'
import { generateBuildingPlan } from './buildingPlan'
import type { SimulationCommand } from './simulation/commands'
import { createSimulationWorld, type SimulationTickResult, type SimulationWorld, type WorldCommand } from './simulation/world'
import type { GeoPosition } from './simulation/types'
import { generateCommandCenter } from './world/commandCenter'
import { generateConnectivityZones } from './world/connectivityZones'
import { generateBuildingHazards, generateRoadHazards } from './world/hazards'
import { DEFAULT_OBJECTIVE_CONFIG, type WorldObjectiveDataset } from './world/objectives'
import { buildRoadGraph, type RoadGraph } from './world/roadGraph'

interface WorkerControls {
  roadWidthM: number
  roadInsetM: number
  seed: number
  minimapMetersPerPixel: number
  buildingStepM: number
  buildingSizeM: number
  buildingMinHeightM: number
  buildingMaxHeightM: number
  buildingMinCenterDistanceM: number
  buildingRoadClearanceM: number
}

interface WorkerSimulationRequest {
  tickMs: number
  quadcopterSpeedMps: number
  fixedWingSpeedMps: number
  quadcopterAltitudeM: number
  laneSpacingM: number
  marginM: number
  captureIntervalSec: number
}

type WorkerRequest =
  | {
      type: 'generate'
      controls: WorkerControls
      simulation: WorkerSimulationRequest
      roads: FeatureCollection
    }
  | {
      type: 'command'
      command: SimulationCommand
    }

type WorkerResponse =
  | {
      type: 'phase'
      phase: string
      elapsedMs: number
      details?: Record<string, number>
    }
  | {
      type: 'done'
      elapsedMs: number
      result: {
        metersPerUnit: number
        footprint: ReturnType<typeof buildRoadFootprint>
        buildings: ReturnType<typeof generateBuildingPlan>['buildings']
        objectives: WorldObjectiveDataset
        roadGraph: RoadGraph
        suggestedSpawn: GeoPosition | null
        snapshot: SimulationTickResult
      }
    }
  | {
      type: 'sim_tick'
      snapshot: SimulationTickResult
    }
  | {
      type: 'sim_event'
          event:
        | {
            type: 'agent_spawned'
            worldTimeMs: number
            agentId: string
            modality: 'quadcopter' | 'fixed_wing' | 'agv'
            sensors: import('./sensors/types').SensorManifest[]
          }
        | {
            type: 'error'
            message: string
          }
    }

let tickTimer: number | null = null
let simWorld: SimulationWorld | null = null
let projectToWorld: ((position: GeoPosition) => { x: number; y: number; z: number }) | null = null
const MAX_WORLD_BUILDINGS = 10_000

const postPhase = (phase: string, elapsedMs: number, details?: Record<string, number>) => {
  self.postMessage({ type: 'phase', phase, elapsedMs, details } satisfies WorkerResponse)
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  if (event.data.type === 'command') {
    if (!simWorld || !projectToWorld) return
    let worldCommand: WorldCommand | null
    try {
      worldCommand = translateCommand(event.data.command, projectToWorld)
    } catch (error) {
      self.postMessage({
        type: 'sim_event',
        event: {
          type: 'error',
          message: error instanceof Error ? error.message : 'Failed to translate command',
        },
      } satisfies WorkerResponse)
      return
    }
    if (!worldCommand) return
    for (const simEvent of simWorld.applyCommand(worldCommand)) {
      self.postMessage({ type: 'sim_event', event: simEvent } satisfies WorkerResponse)
    }
    return
  }

  if (tickTimer != null) {
    clearInterval(tickTimer)
    tickTimer = null
  }

  const totalStart = performance.now()
  const { controls, roads, simulation } = event.data

  const timed = <T,>(phase: string, fn: () => T, details?: (value: T) => Record<string, number> | undefined): T => {
    const start = performance.now()
    const value = fn()
    postPhase(phase, performance.now() - start, details?.(value))
    return value
  }

  const proj = timed('projector', () => makeProjector(roads.features), (value) => ({
    metersPerUnit: value.metersPerUnit,
    worldSize: value.worldSize,
  }))
  projectToWorld = (position) => {
    const world = proj.project(position.lng, position.lat)
    return {
      x: world.x,
      y: position.alt / proj.metersPerUnit,
      z: world.z,
    }
  }

  const footprint = timed('roadFootprint', () => buildRoadFootprint(roads, proj, {
    roadWidth: controls.roadWidthM / proj.metersPerUnit,
    intersectionInset: controls.roadInsetM / proj.metersPerUnit,
  }), (value) => ({
    polygons: value.polygons.length,
  }))

  const margin = controls.buildingSizeM / proj.metersPerUnit
  const raster = timed('rasterCreate', () => createRasterWorld({
    minX: footprint.minX - margin,
    maxX: footprint.maxX + margin,
    minZ: footprint.minZ - margin,
    maxZ: footprint.maxZ + margin,
    metersPerPixel: controls.minimapMetersPerPixel,
    metersPerUnit: proj.metersPerUnit,
  }), (value) => ({
    width: value.width,
    height: value.height,
    cells: value.width * value.height,
  }))

  timed('rasterizeRoads', () => rasterizeRoads(raster, footprint.polygons))
  timed('roadDilation', () => dilateRoadMask(raster, controls.buildingRoadClearanceM))

  const buildingPlan = timed('buildingPlan', () => generateBuildingPlan(raster, {
    seed: controls.seed,
    stepM: controls.buildingStepM,
    buildingSizeM: controls.buildingSizeM,
    minHeightM: controls.buildingMinHeightM,
    maxHeightM: controls.buildingMaxHeightM,
    minCenterDistanceM: controls.buildingMinCenterDistanceM,
    maxRoadDistanceM: 100,
    maxBuildingCount: MAX_WORLD_BUILDINGS,
  }), (value) => ({
    candidates: value.candidates.length,
    acceptedBeforeRoadLimit: value.acceptedBeforeRoadLimit,
    buildingsAfterRoadLimit: value.buildingsAfterRoadLimit,
    finalBuildings: value.buildings.length,
    maxBuildingCount: MAX_WORLD_BUILDINGS,
  }))

  const roadGraph = timed('roadGraph', () => buildRoadGraph(roads, proj), (value) => ({
    nodes: value.nodes.length,
    edges: value.edges.length,
  }))
  const objectiveConfig = DEFAULT_OBJECTIVE_CONFIG
  const commandCenter = timed('commandCenter', () => generateCommandCenter(roadGraph, proj, controls.seed))
  const buildingHazards = timed('buildingHazards', () => generateBuildingHazards(
    buildingPlan.buildings,
    proj,
    controls.seed,
    proj.metersPerUnit,
    objectiveConfig
  ), (value) => ({
    count: value.length,
  }))
  const roadHazards = timed('roadHazards', () => generateRoadHazards(
    roadGraph,
    proj,
    commandCenter,
    buildingHazards,
    controls.seed,
    proj.metersPerUnit,
    objectiveConfig
  ), (value) => ({
    count: value.length,
  }))
  const connectivityZones = timed('connectivityZones', () => generateConnectivityZones(
    roadGraph,
    proj,
    controls.seed,
    proj.metersPerUnit,
    objectiveConfig
  ), (value) => ({
    count: value.length,
  }))
  const objectives: WorldObjectiveDataset = {
    commandCenter,
    buildingHazards,
    roadHazards,
    connectivityZones,
  }
  const suggestedSpawn = {
    lat: commandCenter.geoPosition.lat,
    lng: commandCenter.geoPosition.lng,
    alt: simulation.quadcopterAltitudeM,
  }

  simWorld = createSimulationWorld({
    tickMs: simulation.tickMs,
    worldTimeMs: Date.now(),
    defaults: {
      quadcopterSpeed: simulation.quadcopterSpeedMps / proj.metersPerUnit,
      fixedWingSpeed: simulation.fixedWingSpeedMps / proj.metersPerUnit,
      fixedWingMinSpeed: 20 / proj.metersPerUnit,
      fixedWingMaxSpeed: 60 / proj.metersPerUnit,
      fixedWingRudderTurnRateDegPerSec: 18,
      fixedWingAileronRollRateDegPerSec: 35,
      fixedWingElevatorPitchRateDegPerSec: 18,
      fixedWingBankTurnRateDegPerSec: 12,
      fixedWingThrottleAccelPerSec: 8 / proj.metersPerUnit,
      agvMaxForwardSpeed: 17.88 / proj.metersPerUnit,
      agvMaxReverseSpeed: 4.47 / proj.metersPerUnit,
      agvAccelerationRate: 3.5 / proj.metersPerUnit,
      agvCoastDecelerationRate: 1.5 / proj.metersPerUnit,
      agvBrakeDecelerationRate: 6 / proj.metersPerUnit,
      agvMaxTurnRateMovingDegPerSec: 35,
      agvMaxTurnRateStoppedDegPerSec: 12,
      agvStoppedSpeedEpsilon: 0.1 / proj.metersPerUnit,
    },
  })

  const initialSnapshot = simWorld.getSnapshot()
  self.postMessage({
    type: 'done',
    elapsedMs: performance.now() - totalStart,
    result: {
      metersPerUnit: proj.metersPerUnit,
      footprint,
      buildings: buildingPlan.buildings,
      objectives,
      roadGraph,
      suggestedSpawn,
      snapshot: initialSnapshot,
    },
  } satisfies WorkerResponse)

  tickTimer = self.setInterval(() => {
    if (!simWorld) return
    const snapshot = simWorld.tick()
    self.postMessage({ type: 'sim_tick', snapshot } satisfies WorkerResponse)
  }, simulation.tickMs)
}

function translateCommand(
  command: SimulationCommand,
  projectToWorld: (position: GeoPosition) => { x: number; y: number; z: number }
): WorldCommand | null {
  switch (command.type) {
    case 'spawn_agent':
      return {
        type: 'spawn_agent',
        agentId: command.agentId,
        modality: command.modality,
        start: projectToWorld(command.start),
        speed: command.speed,
        headingDeg: command.headingDeg,
        pitchDeg: command.pitchDeg,
        rollDeg: command.rollDeg,
        waypoints: command.waypoints?.map(projectToWorld),
        sensors: command.sensors,
      }
    case 'set_waypoints':
      return {
        ...command,
        waypoints: command.waypoints.map(projectToWorld),
      }
    case 'set_sensor_orientation':
      return command
    case 'set_fixed_wing_controls':
      return command
    case 'set_agv_controls':
      return command
    case 'set_debug_marker':
      return null
  }
}

export {}
