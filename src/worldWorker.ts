import type { FeatureCollection } from 'geojson'
import { makeProjector } from './project'
import { buildRoadFootprint } from './roadFootprint'
import { createRasterWorld, dilateRoadMask, rasterizeRoads } from './raster'
import { generateBuildingPlan } from './buildingPlan'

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

interface WorkerRequest {
  type: 'generate'
  controls: WorkerControls
  roads: FeatureCollection
}

interface WorkerPhaseMessage {
  type: 'phase'
  phase: string
  elapsedMs: number
  details?: Record<string, number>
}

interface WorkerDoneMessage {
  type: 'done'
  elapsedMs: number
  result: {
    metersPerUnit: number
    footprint: ReturnType<typeof buildRoadFootprint>
    buildings: ReturnType<typeof generateBuildingPlan>['buildings']
  }
}

type WorkerResponse = WorkerPhaseMessage | WorkerDoneMessage

const postPhase = (phase: string, elapsedMs: number, details?: Record<string, number>) => {
  self.postMessage({ type: 'phase', phase, elapsedMs, details } satisfies WorkerResponse)
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  if (event.data.type !== 'generate') return

  const totalStart = performance.now()
  const { controls, roads } = event.data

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
  }), (value) => ({
    candidates: value.candidates.length,
    buildings: value.buildings.length,
  }))

  self.postMessage({
    type: 'done',
    elapsedMs: performance.now() - totalStart,
    result: {
      metersPerUnit: proj.metersPerUnit,
      footprint,
      buildings: buildingPlan.buildings,
    },
  } satisfies WorkerDoneMessage)
}

export {}
