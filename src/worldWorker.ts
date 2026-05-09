import type { FeatureCollection } from 'geojson'
import { makeProjector } from './project'
import { buildRoadFootprint } from './roadFootprint'
import { createRasterWorld, dilateRoadMask, rasterizeRoads } from './raster'
import { generateBuildingPlan } from './buildingPlan'
import { buildSweepFlightPlan, computeBuildingBounds } from './simulation/flightPlan'
import { createSimulationWorld, type SimulationTickResult, type SimulationWorld } from './simulation/world'
import type { WaypointPosition } from './simulation/types'
import type { SimulationCommand } from './simulation/commands'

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
  quadcopterAltitudeM: number
  laneSpacingM: number
  marginM: number
  captureIntervalSec: number
  quadcopterWaypoints?: WaypointPosition[]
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
        flightPlan: ReturnType<typeof buildSweepFlightPlan> | null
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
            modality: 'quadcopter'
          }
        | {
            type: 'error'
            message: string
          }
    }

let tickTimer: number | null = null
let simWorld: SimulationWorld | null = null

const postPhase = (phase: string, elapsedMs: number, details?: Record<string, number>) => {
  self.postMessage({ type: 'phase', phase, elapsedMs, details } satisfies WorkerResponse)
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  if (event.data.type === 'command') {
    if (!simWorld) return
    for (const simEvent of simWorld.applyCommand(event.data.command)) {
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
  }), (value) => ({
    candidates: value.candidates.length,
    acceptedBeforeRoadLimit: value.acceptedBeforeRoadLimit,
    buildingsAfterRoadLimit: value.buildings.length,
  }))

  const bounds = computeBuildingBounds(buildingPlan.buildings)
  const mockFlightPlan = bounds ? timed('mockFlightPlan', () => buildSweepFlightPlan(bounds, {
    altitude: simulation.quadcopterAltitudeM / proj.metersPerUnit,
    laneSpacing: simulation.laneSpacingM / proj.metersPerUnit,
    margin: simulation.marginM / proj.metersPerUnit,
  }), (value) => ({
    waypoints: value.waypoints.length,
  })) : null

  simWorld = createSimulationWorld({
    tickMs: simulation.tickMs,
    worldTimeMs: Date.now(),
    defaults: {
      quadcopterSpeed: simulation.quadcopterSpeedMps / proj.metersPerUnit,
      mockWaypoints: simulation.quadcopterWaypoints?.map((waypoint) => ({ ...waypoint })) ?? mockFlightPlan?.waypoints ?? [],
      cameraSensorId: 'quadcopter-camera-1',
      cameraCaptureIntervalMs: simulation.captureIntervalSec * 1000,
      cameraOrientation: {
        panDeg: 0,
        tiltDeg: -90,
      },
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
      flightPlan: mockFlightPlan,
      snapshot: initialSnapshot,
    },
  } satisfies WorkerResponse)

  tickTimer = self.setInterval(() => {
    if (!simWorld) return
    const snapshot = simWorld.tick()
    self.postMessage({ type: 'sim_tick', snapshot } satisfies WorkerResponse)
  }, simulation.tickMs)
}

export {}
