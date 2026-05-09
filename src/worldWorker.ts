import type { FeatureCollection } from 'geojson'
import { makeProjector } from './project'
import { buildRoadFootprint } from './roadFootprint'
import { createRasterWorld, dilateRoadMask, rasterizeRoads } from './raster'
import { generateBuildingPlan } from './buildingPlan'
import { buildSweepFlightPlan, computeBuildingBounds } from './simulation/flightPlan'
import { createSimulationWorld, type SimulationTickResult } from './simulation/world'
import type { WaypointPosition } from './simulation/types'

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

interface WorkerRequest {
  type: 'generate'
  controls: WorkerControls
  simulation: WorkerSimulationRequest
  roads: FeatureCollection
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
        snapshot: SimulationTickResult | null
      }
    }
  | {
      type: 'sim_tick'
      snapshot: SimulationTickResult
    }

let tickTimer: number | null = null

const postPhase = (phase: string, elapsedMs: number, details?: Record<string, number>) => {
  self.postMessage({ type: 'phase', phase, elapsedMs, details } satisfies WorkerResponse)
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  if (event.data.type !== 'generate') return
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

  const activeWaypoints = simulation.quadcopterWaypoints?.map((waypoint) => ({ ...waypoint })) ?? mockFlightPlan?.waypoints ?? []
  const waypointSource = simulation.quadcopterWaypoints ? 'client_provided' : 'mock_sweep_from_building_bounds'

  const simWorld = activeWaypoints.length > 0 ? createSimulationWorld({
    tickMs: simulation.tickMs,
    worldTimeMs: Date.now(),
    quadcopter: {
      id: 'quadcopter-1',
      start: activeWaypoints[0],
      speed: simulation.quadcopterSpeedMps / proj.metersPerUnit,
      waypoints: activeWaypoints,
      waypointSource,
    },
    cameraSensor: {
      id: 'quadcopter-camera-1',
      captureIntervalMs: simulation.captureIntervalSec * 1000,
    },
  }) : null

  const initialSnapshot = simWorld?.getSnapshot() ?? null

  self.postMessage({
    type: 'done',
    elapsedMs: performance.now() - totalStart,
    result: {
      metersPerUnit: proj.metersPerUnit,
      footprint,
      buildings: buildingPlan.buildings,
      flightPlan: {
        bounds: mockFlightPlan?.bounds ?? { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
        waypoints: activeWaypoints,
      },
      snapshot: initialSnapshot,
    },
  } satisfies WorkerResponse)

  if (simWorld) {
    tickTimer = self.setInterval(() => {
      const snapshot = simWorld.tick()
      self.postMessage({ type: 'sim_tick', snapshot } satisfies WorkerResponse)
    }, simulation.tickMs)
  }
}

export {}
