import type { BuildingInstance } from '../types'
import type { WaypointPosition } from './types'

export interface SweepBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface FlightPlan {
  bounds: SweepBounds
  waypoints: WaypointPosition[]
}

export interface FlightPlanOptions {
  altitude: number
  laneSpacing: number
  margin: number
}

export function computeBuildingBounds(buildings: BuildingInstance[]): SweepBounds | null {
  if (buildings.length === 0) return null

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity

  for (const building of buildings) {
    minX = Math.min(minX, building.x - building.width * 0.5)
    maxX = Math.max(maxX, building.x + building.width * 0.5)
    minZ = Math.min(minZ, building.z - building.depth * 0.5)
    maxZ = Math.max(maxZ, building.z + building.depth * 0.5)
  }

  return { minX, maxX, minZ, maxZ }
}

export function buildSweepFlightPlan(bounds: SweepBounds, options: FlightPlanOptions): FlightPlan {
  const padded: SweepBounds = {
    minX: bounds.minX - options.margin,
    maxX: bounds.maxX + options.margin,
    minZ: bounds.minZ - options.margin,
    maxZ: bounds.maxZ + options.margin,
  }

  const waypoints: WaypointPosition[] = []
  let currentZ = padded.minZ
  let leftToRight = true

  while (currentZ <= padded.maxZ + 1e-6) {
    waypoints.push({
      x: leftToRight ? padded.minX : padded.maxX,
      y: options.altitude,
      z: currentZ,
    })
    waypoints.push({
      x: leftToRight ? padded.maxX : padded.minX,
      y: options.altitude,
      z: currentZ,
    })
    currentZ += options.laneSpacing
    leftToRight = !leftToRight
  }

  return { bounds: padded, waypoints }
}
