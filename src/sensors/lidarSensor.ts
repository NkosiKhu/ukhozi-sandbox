import * as THREE from 'three'
import { resolveSensorPose } from './poseResolver'
import type { LidarPoint, LidarSensorManifest, SensorOrientation } from './types'
import type { BuildingInstance } from '../types'
import type { SimulationAgentSnapshot } from '../simulation/world'

interface BuildingBounds {
  index: number
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
  centerX: number
  centerY: number
  centerZ: number
}

interface BuildingGrid {
  cellSize: number
  cells: Map<string, BuildingBounds[]>
}

export interface LidarCaptureResult {
  pointsLocal: LidarPoint[]
  raySegments: Array<{
    start: THREE.Vector3
    end: THREE.Vector3
    hit: boolean
  }>
  hitPointsWorld: THREE.Vector3[]
}

export interface LidarSensorController {
  sensor: LidarSensorManifest
  captureNow(agent: SimulationAgentSnapshot, orientation: SensorOrientation): LidarCaptureResult
}

export function createLidarSensorController(
  sensor: LidarSensorManifest,
  buildings: BuildingInstance[],
  options?: {
    terrainHeight?: number
    gridCellSize?: number
  }
): LidarSensorController {
  const grid = buildBuildingGrid(buildings, options?.gridCellSize ?? 20)
  const terrainHeight = options?.terrainHeight ?? 0

  return {
    sensor,
    captureNow(agent, orientation) {
      const pose = resolveSensorPose({
        position: agent.position,
        orientation: agent.orientation,
      }, sensor, orientation)

      const range = sensor.config.maxRangeM
      const candidates = queryCandidates(grid, pose.position, range)
        .filter((building) => isCandidateInSector(building, pose, sensor, range))

      const pointsLocal: LidarPoint[] = []
      const raySegments: LidarCaptureResult['raySegments'] = []
      const hitPointsWorld: THREE.Vector3[] = []
      const hCount = sensor.config.hDensity
      const vCount = sensor.config.vDensity
      const hStep = hCount > 1 ? sensor.config.hFovDeg / (hCount - 1) : 0
      const vStep = vCount > 1 ? sensor.config.vFovDeg / (vCount - 1) : 0
      const hStart = -sensor.config.hFovDeg * 0.5
      const vStart = -sensor.config.vFovDeg * 0.5
      const origin = new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z)
      const basisForward = new THREE.Vector3(pose.forward.x, pose.forward.y, pose.forward.z)
      const basisRight = new THREE.Vector3(pose.right.x, pose.right.y, pose.right.z)
      const basisUp = new THREE.Vector3(pose.up.x, pose.up.y, pose.up.z)

      for (let v = 0; v < vCount; v++) {
        for (let h = 0; h < hCount; h++) {
          const pan = hStart + h * hStep
          const tilt = vStart + v * vStep
          const direction = basisForward.clone()
            .applyAxisAngle(basisUp, THREE.MathUtils.degToRad(pan))
            .applyAxisAngle(basisRight.clone().applyAxisAngle(basisUp, THREE.MathUtils.degToRad(pan)), THREE.MathUtils.degToRad(-tilt))
            .normalize()

          const hit = castRay(origin, direction, candidates, terrainHeight, range)
          const endpoint = hit
            ? hit.point.clone()
            : origin.clone().add(direction.clone().multiplyScalar(range))
          raySegments.push({
            start: origin.clone(),
            end: endpoint.clone(),
            hit: Boolean(hit),
          })

          if (!hit) continue
          hitPointsWorld.push(hit.point)
          const local = hit.point.clone().sub(origin)
          pointsLocal.push({
            x: local.dot(basisForward),
            y: local.dot(basisRight),
            z: local.dot(basisUp),
          })
        }
      }

      return {
        pointsLocal,
        raySegments,
        hitPointsWorld,
      }
    },
  }
}

function buildBuildingGrid(buildings: BuildingInstance[], cellSize: number): BuildingGrid {
  const cells = new Map<string, BuildingBounds[]>()
  buildings.forEach((building, index) => {
    const halfWidth = building.width * 0.5
    const halfDepth = building.depth * 0.5
    const centerY = building.height * 0.3
    const halfHeight = building.height * 0.5
    const bounds: BuildingBounds = {
      index,
      minX: building.x - halfWidth,
      maxX: building.x + halfWidth,
      minY: centerY - halfHeight,
      maxY: centerY + halfHeight,
      minZ: building.z - halfDepth,
      maxZ: building.z + halfDepth,
      centerX: building.x,
      centerY,
      centerZ: building.z,
    }
    const minCol = Math.floor(bounds.minX / cellSize)
    const maxCol = Math.floor(bounds.maxX / cellSize)
    const minRow = Math.floor(bounds.minZ / cellSize)
    const maxRow = Math.floor(bounds.maxZ / cellSize)
    for (let col = minCol; col <= maxCol; col++) {
      for (let row = minRow; row <= maxRow; row++) {
        const key = `${col}:${row}`
        const bucket = cells.get(key)
        if (bucket) {
          bucket.push(bounds)
        } else {
          cells.set(key, [bounds])
        }
      }
    }
  })
  return { cellSize, cells }
}

function queryCandidates(grid: BuildingGrid, origin: { x: number; y: number; z: number }, range: number): BuildingBounds[] {
  const minCol = Math.floor((origin.x - range) / grid.cellSize)
  const maxCol = Math.floor((origin.x + range) / grid.cellSize)
  const minRow = Math.floor((origin.z - range) / grid.cellSize)
  const maxRow = Math.floor((origin.z + range) / grid.cellSize)
  const unique = new Map<number, BuildingBounds>()
  for (let col = minCol; col <= maxCol; col++) {
    for (let row = minRow; row <= maxRow; row++) {
      const bucket = grid.cells.get(`${col}:${row}`)
      if (!bucket) continue
      for (const building of bucket) unique.set(building.index, building)
    }
  }
  return [...unique.values()]
}

function isCandidateInSector(
  building: BuildingBounds,
  pose: ReturnType<typeof resolveSensorPose>,
  sensor: LidarSensorManifest,
  range: number
): boolean {
  const toCenter = new THREE.Vector3(
    building.centerX - pose.position.x,
    building.centerY - pose.position.y,
    building.centerZ - pose.position.z
  )
  const distance = toCenter.length()
  if (distance > range) return false

  const forward = new THREE.Vector3(pose.forward.x, pose.forward.y, pose.forward.z)
  const right = new THREE.Vector3(pose.right.x, pose.right.y, pose.right.z)
  const up = new THREE.Vector3(pose.up.x, pose.up.y, pose.up.z)
  const localX = toCenter.dot(right)
  const localY = toCenter.dot(up)
  const localZ = toCenter.dot(forward)
  if (localZ <= sensor.config.nearPlaneM) return false

  const hAngle = THREE.MathUtils.radToDeg(Math.atan2(localX, localZ))
  const vAngle = THREE.MathUtils.radToDeg(Math.atan2(localY, Math.hypot(localX, localZ)))
  return Math.abs(hAngle) <= sensor.config.hFovDeg * 0.6 && Math.abs(vAngle) <= sensor.config.vFovDeg * 0.6
}

function castRay(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  candidates: BuildingBounds[],
  terrainHeight: number,
  range: number
): { point: THREE.Vector3; distance: number } | null {
  let nearest: { point: THREE.Vector3; distance: number } | null = intersectGround(origin, direction, terrainHeight, range)
  for (const building of candidates) {
    const hit = intersectAabb(origin, direction, building, range)
    if (!hit) continue
    if (!nearest || hit.distance < nearest.distance) nearest = hit
  }
  return nearest
}

function intersectGround(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  terrainHeight: number,
  range: number
): { point: THREE.Vector3; distance: number } | null {
  if (Math.abs(direction.y) < 1e-6) return null
  const distance = (terrainHeight - origin.y) / direction.y
  if (distance <= 0 || distance > range) return null
  return {
    distance,
    point: origin.clone().add(direction.clone().multiplyScalar(distance)),
  }
}

function intersectAabb(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  bounds: BuildingBounds,
  range: number
): { point: THREE.Vector3; distance: number } | null {
  let tMin = 0
  let tMax = range

  const axes: Array<['x' | 'y' | 'z', number, number]> = [
    ['x', bounds.minX, bounds.maxX],
    ['y', bounds.minY, bounds.maxY],
    ['z', bounds.minZ, bounds.maxZ],
  ]

  for (const [axis, min, max] of axes) {
    const dir = direction[axis]
    const start = origin[axis]
    if (Math.abs(dir) < 1e-6) {
      if (start < min || start > max) return null
      continue
    }
    const inv = 1 / dir
    let t1 = (min - start) * inv
    let t2 = (max - start) * inv
    if (t1 > t2) [t1, t2] = [t2, t1]
    tMin = Math.max(tMin, t1)
    tMax = Math.min(tMax, t2)
    if (tMin > tMax) return null
  }

  if (tMin <= 0 || tMin > range) return null
  return {
    distance: tMin,
    point: origin.clone().add(direction.clone().multiplyScalar(tMin)),
  }
}
