import { isBlockedAtWorld } from './raster'
import { createRng, randomRange } from './seed'
import type { BuildingInstance, CandidateCenter, CandidateResult, RasterWorld } from './types'

export interface BuildingPlanOptions {
  seed: number
  stepM: number
  buildingSizeM: number
  minHeightM: number
  maxHeightM: number
  minCenterDistanceM: number
}

export function generateBuildingPlan(
  raster: RasterWorld,
  options: BuildingPlanOptions
): { candidates: CandidateResult[]; buildings: BuildingInstance[] } {
  const stepUnits = options.stepM / raster.metersPerUnit
  const sizeUnits = options.buildingSizeM / raster.metersPerUnit
  const minCenterDistanceUnits = options.minCenterDistanceM / raster.metersPerUnit
  const acceptedCenters: CandidateCenter[] = []
  const candidates: CandidateResult[] = []
  const buildings: BuildingInstance[] = []
  const rng = createRng(options.seed)

  for (let z = raster.minZ + stepUnits * 0.5; z <= raster.maxZ - stepUnits * 0.5; z += stepUnits) {
    for (let x = raster.minX + stepUnits * 0.5; x <= raster.maxX - stepUnits * 0.5; x += stepUnits) {
      const center = toCenter(raster, x, z)
      if (isBlockedAtWorld(raster, center.x, center.z)) {
        candidates.push({ center, accepted: false, reason: 'road' })
        continue
      }

      let tooClose = false
      for (const other of acceptedCenters) {
        if (Math.hypot(other.x - center.x, other.z - center.z) < minCenterDistanceUnits) {
          tooClose = true
          break
        }
      }
      if (tooClose) {
        candidates.push({ center, accepted: false, reason: 'spacing' })
        continue
      }

      acceptedCenters.push(center)
      candidates.push({ center, accepted: true, reason: 'ok' })
      buildings.push({
        x: center.x,
        z: center.z,
        width: sizeUnits,
        depth: sizeUnits,
        height: randomRange(rng, options.minHeightM, options.maxHeightM) / raster.metersPerUnit,
      })
    }
  }

  return { candidates, buildings }
}

function toCenter(raster: RasterWorld, x: number, z: number): CandidateCenter {
  const col = Math.floor((x - raster.minX) / raster.unitsPerPixel)
  const row = Math.floor((z - raster.minZ) / raster.unitsPerPixel)
  return { x, z, col, row }
}
