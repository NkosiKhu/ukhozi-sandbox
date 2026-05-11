import { isBlockedAtWorld, pixelToWorld } from './raster'
import { createRng, randomRange } from './seed'
import type { BuildingInstance, BuildingVariant, CandidateCenter, CandidateResult, RasterWorld } from './types'

const BUILDING_MODULE_HEIGHTS_M: Record<BuildingVariant, number> = {
  skinny: 21.276,
  jutty: 10.8,
}

export interface BuildingPlanOptions {
  seed: number
  stepM: number
  buildingSizeM: number
  minHeightM: number
  maxHeightM: number
  minCenterDistanceM: number
  maxRoadDistanceM?: number
  maxBuildingCount?: number
}

export function generateBuildingPlan(
  raster: RasterWorld,
  options: BuildingPlanOptions
): {
  candidates: CandidateResult[]
  buildings: BuildingInstance[]
  acceptedBeforeRoadLimit: number
  buildingsAfterRoadLimit: number
} {
  const stepUnits = options.stepM / raster.metersPerUnit
  const sizeUnits = options.buildingSizeM / raster.metersPerUnit
  const minCenterDistanceUnits = options.minCenterDistanceM / raster.metersPerUnit
  const minCenterDistanceSq = minCenterDistanceUnits * minCenterDistanceUnits
  const acceptedCenterBuckets = new Map<string, CandidateCenter[]>()
  const candidates: CandidateResult[] = []
  const buildings: BuildingInstance[] = []
  const heightRng = createRng(options.seed)
  const variantRng = createRng(options.seed ^ 0x9E3779B9)
  let acceptedBuildingCount = 0

  for (let z = raster.minZ + stepUnits * 0.5; z <= raster.maxZ - stepUnits * 0.5; z += stepUnits) {
    for (let x = raster.minX + stepUnits * 0.5; x <= raster.maxX - stepUnits * 0.5; x += stepUnits) {
      const center = toCenter(raster, x, z)
      if (isBlockedAtWorld(raster, center.x, center.z)) {
        candidates.push({ center, accepted: false, reason: 'road' })
        continue
      }

      let tooClose = false
      const baseBucket = worldToBucket(center.x, center.z, raster.minX, raster.minZ, minCenterDistanceUnits)
      for (let dz = -1; dz <= 1 && !tooClose; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const bucket = acceptedCenterBuckets.get(`${baseBucket.bx + dx}:${baseBucket.bz + dz}`)
          if (!bucket) continue
          for (const other of bucket) {
            const deltaX = other.x - center.x
            const deltaZ = other.z - center.z
            if (deltaX * deltaX + deltaZ * deltaZ < minCenterDistanceSq) {
              tooClose = true
              break
            }
          }
          if (tooClose) break
        }
      }
      if (tooClose) {
        candidates.push({ center, accepted: false, reason: 'spacing' })
        continue
      }

      const bucketKeyForCenter = bucketKey(center.x, center.z, raster.minX, raster.minZ, minCenterDistanceUnits)
      const bucket = acceptedCenterBuckets.get(bucketKeyForCenter)
      if (bucket) {
        bucket.push(center)
      } else {
        acceptedCenterBuckets.set(bucketKeyForCenter, [center])
      }
      candidates.push({ center, accepted: true, reason: 'ok' })
      const targetHeight = randomRange(heightRng, options.minHeightM, options.maxHeightM) / raster.metersPerUnit
      const variant = variantRng() < 0.5 ? 'jutty' : 'skinny'
      const moduleHeight = BUILDING_MODULE_HEIGHTS_M[variant] / raster.metersPerUnit
      const stackCount = Math.max(1, Math.ceil(targetHeight / moduleHeight))
      const realizedHeight = stackCount * moduleHeight
      buildings.push({
        id: `building-${acceptedBuildingCount}`,
        x: center.x,
        z: center.z,
        width: sizeUnits,
        depth: sizeUnits,
        height: realizedHeight,
        targetHeight,
        realizedHeight,
        variant,
        moduleHeight,
        stackCount,
      })
      acceptedBuildingCount += 1
    }
  }

  const filteredBuildings = options.maxRoadDistanceM != null
    ? filterBuildingsNearRoads(raster, buildings, options.maxRoadDistanceM)
    : buildings

  const cappedBuildings = options.maxBuildingCount != null
    ? filteredBuildings.slice(0, options.maxBuildingCount)
    : filteredBuildings

  return {
    candidates,
    buildings: cappedBuildings,
    acceptedBeforeRoadLimit: buildings.length,
    buildingsAfterRoadLimit: filteredBuildings.length,
  }
}

function toCenter(raster: RasterWorld, x: number, z: number): CandidateCenter {
  const col = Math.floor((x - raster.minX) / raster.unitsPerPixel)
  const row = Math.floor((z - raster.minZ) / raster.unitsPerPixel)
  return { x, z, col, row }
}

function filterBuildingsNearRoads(
  raster: RasterWorld,
  buildings: BuildingInstance[],
  maxRoadDistanceM: number
): BuildingInstance[] {
  const maxDistanceUnits = maxRoadDistanceM / raster.metersPerUnit
  const bucketSize = maxDistanceUnits
  const roadBuckets = new Map<string, Array<{ x: number; z: number }>>()

  for (let row = 0; row < raster.height; row++) {
    for (let col = 0; col < raster.width; col++) {
      if (raster.roadMask[row * raster.width + col] !== 1) continue
      const point = pixelToWorld(raster, col, row)
      const key = bucketKey(point.x, point.z, raster.minX, raster.minZ, bucketSize)
      const bucket = roadBuckets.get(key)
      if (bucket) {
        bucket.push(point)
      } else {
        roadBuckets.set(key, [point])
      }
    }
  }

  const maxDistanceSq = maxDistanceUnits * maxDistanceUnits
  return buildings.filter((building) => {
    const baseKey = worldToBucket(building.x, building.z, raster.minX, raster.minZ, bucketSize)
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = roadBuckets.get(`${baseKey.bx + dx}:${baseKey.bz + dz}`)
        if (!bucket) continue
        for (const roadPoint of bucket) {
          const deltaX = roadPoint.x - building.x
          const deltaZ = roadPoint.z - building.z
          if (deltaX * deltaX + deltaZ * deltaZ <= maxDistanceSq) {
            return true
          }
        }
      }
    }
    return false
  })
}

function worldToBucket(x: number, z: number, minX: number, minZ: number, bucketSize: number): { bx: number; bz: number } {
  return {
    bx: Math.floor((x - minX) / bucketSize),
    bz: Math.floor((z - minZ) / bucketSize),
  }
}

function bucketKey(x: number, z: number, minX: number, minZ: number, bucketSize: number): string {
  const { bx, bz } = worldToBucket(x, z, minX, minZ, bucketSize)
  return `${bx}:${bz}`
}
