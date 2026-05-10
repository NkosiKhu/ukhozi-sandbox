import type { GeoPosition } from '../simulation/types'
import type { BuildingVariant } from '../types'

export interface WorldPoint {
  x: number
  y: number
  z: number
}

export interface ObjectiveGeoPoint extends GeoPosition {}

export interface CommandCenterObjective {
  id: string
  edgeId: number
  worldPosition: WorldPoint
  geoPosition: ObjectiveGeoPoint
}

export type BuildingHazardType = 'fire' | 'help'

export interface BuildingHazardObjective {
  id: string
  type: BuildingHazardType
  buildingId: string
  buildingVariant: BuildingVariant
  stackLevel: number
  worldPosition: WorldPoint
  geoPosition: ObjectiveGeoPoint
  radius: number
  radiusM: number
}

export interface RoadHazardObjective {
  id: string
  type: 'debris'
  edgeId: number
  worldPosition: WorldPoint
  geoPosition: ObjectiveGeoPoint
  radius: number
  radiusM: number
}

export interface ConnectivityZoneObjective {
  id: string
  worldPosition: WorldPoint
  geoPosition: ObjectiveGeoPoint
  radius: number
  radiusM: number
  renderHeight: number
}

export interface WorldObjectiveDataset {
  commandCenter: CommandCenterObjective
  buildingHazards: BuildingHazardObjective[]
  roadHazards: RoadHazardObjective[]
  connectivityZones: ConnectivityZoneObjective[]
}

export interface ObjectiveGenerationConfig {
  fireRatePerBlock: number
  helpRatePerBuilding: number
  extraDebrisRate: number
  debrisHazardBiasDistanceM: number
  debrisHazardBiasRate: number
  connectivityZoneCount: number
  connectivityZoneRadiusM: number
  connectivityZoneHeightM: number
  buildingHazardRadiusM: number
  debrisRadiusM: number
}

export const DEFAULT_OBJECTIVE_CONFIG: ObjectiveGenerationConfig = {
  fireRatePerBlock: 0.00018,
  helpRatePerBuilding: 0.00134,
  extraDebrisRate: 0.035,
  debrisHazardBiasDistanceM: 120,
  debrisHazardBiasRate: 0.5,
  connectivityZoneCount: 6,
  connectivityZoneRadiusM: 40,
  connectivityZoneHeightM: 320,
  buildingHazardRadiusM: 14,
  debrisRadiusM: 5,
}
