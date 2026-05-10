export interface Vec2 {
  x: number
  z: number
}

export interface RoadPolygon {
  points: Vec2[]
}

export interface RoadFootprintResult {
  polygons: RoadPolygon[]
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface RasterWorld {
  width: number
  height: number
  metersPerPixel: number
  metersPerUnit: number
  unitsPerPixel: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  roadMask: Uint8Array
  blockedMask: Uint8Array
}

export interface CandidateCenter {
  x: number
  z: number
  col: number
  row: number
}

export type CandidateReason = 'ok' | 'road' | 'spacing'

export interface CandidateResult {
  center: CandidateCenter
  accepted: boolean
  reason: CandidateReason
}

export type BuildingVariant = 'skinny' | 'jutty'

export interface BuildingInstance {
  id: string
  x: number
  z: number
  width: number
  depth: number
  height: number
  targetHeight: number
  realizedHeight: number
  variant: BuildingVariant
  moduleHeight: number
  stackCount: number
}

export interface MinimapData {
  raster: RasterWorld
  candidates: CandidateResult[]
  buildings: BuildingInstance[]
}

export interface GenerationStats {
  status: string
  roadPolygonCount: number
  rasterWidth: number
  rasterHeight: number
  rasterCells: number
  roadPixels: number
  blockedPixels: number
  candidateCount: number
  acceptedCount: number
  rejectedRoadCount: number
  rejectedSpacingCount: number
  timingsMs: Record<string, number>
  totalMs: number
}
