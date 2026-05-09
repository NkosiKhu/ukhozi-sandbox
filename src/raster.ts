import type { RasterWorld, RoadPolygon } from './types'

export interface RasterOptions {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  metersPerPixel: number
  metersPerUnit: number
}

export function createRasterWorld({
  minX,
  maxX,
  minZ,
  maxZ,
  metersPerPixel,
  metersPerUnit,
}: RasterOptions): RasterWorld {
  const unitsPerPixel = metersPerPixel / metersPerUnit
  const width = Math.max(1, Math.ceil((maxX - minX) / unitsPerPixel))
  const height = Math.max(1, Math.ceil((maxZ - minZ) / unitsPerPixel))

  return {
    width,
    height,
    metersPerPixel,
    metersPerUnit,
    unitsPerPixel,
    minX,
    maxX,
    minZ,
    maxZ,
    roadMask: new Uint8Array(width * height),
    blockedMask: new Uint8Array(width * height),
  }
}

export function worldToPixel(raster: RasterWorld, x: number, z: number): { col: number; row: number } {
  const col = Math.floor((x - raster.minX) / raster.unitsPerPixel)
  const row = Math.floor((z - raster.minZ) / raster.unitsPerPixel)
  return {
    col: Math.max(0, Math.min(raster.width - 1, col)),
    row: Math.max(0, Math.min(raster.height - 1, row)),
  }
}

export function pixelToWorld(raster: RasterWorld, col: number, row: number): { x: number; z: number } {
  return {
    x: raster.minX + (col + 0.5) * raster.unitsPerPixel,
    z: raster.minZ + (row + 0.5) * raster.unitsPerPixel,
  }
}

export function rasterizeRoads(raster: RasterWorld, polygons: RoadPolygon[]): void {
  for (const poly of polygons) {
    if (poly.points.length < 3) continue
    const cols = poly.points.map((p) => worldToPixel(raster, p.x, p.z).col)
    const rows = poly.points.map((p) => worldToPixel(raster, p.x, p.z).row)
    const minCol = Math.max(0, Math.min(...cols))
    const maxCol = Math.min(raster.width - 1, Math.max(...cols))
    const minRow = Math.max(0, Math.min(...rows))
    const maxRow = Math.min(raster.height - 1, Math.max(...rows))

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const { x, z } = pixelToWorld(raster, col, row)
        if (pointInPolygon(x, z, poly.points)) {
          raster.roadMask[row * raster.width + col] = 1
        }
      }
    }
  }
}

export function dilateRoadMask(raster: RasterWorld, clearanceMeters: number): void {
  const radiusPx = Math.ceil(clearanceMeters / raster.metersPerPixel)
  const radiusSq = radiusPx * radiusPx
  raster.blockedMask.fill(0)
  for (let row = 0; row < raster.height; row++) {
    for (let col = 0; col < raster.width; col++) {
      const idx = row * raster.width + col
      if (raster.roadMask[idx] !== 1) continue

      for (let dRow = -radiusPx; dRow <= radiusPx; dRow++) {
        for (let dCol = -radiusPx; dCol <= radiusPx; dCol++) {
          if (dRow * dRow + dCol * dCol > radiusSq) continue
          const nextRow = row + dRow
          const nextCol = col + dCol
          if (nextRow < 0 || nextRow >= raster.height || nextCol < 0 || nextCol >= raster.width) continue
          raster.blockedMask[nextRow * raster.width + nextCol] = 1
        }
      }
    }
  }
}

export function isBlockedAtWorld(raster: RasterWorld, x: number, z: number): boolean {
  const { col, row } = worldToPixel(raster, x, z)
  return raster.blockedMask[row * raster.width + col] === 1
}

export function countMaskPixels(mask: Uint8Array): number {
  let count = 0
  for (const value of mask) {
    if (value === 1) count += 1
  }
  return count
}

export function clearRoadMask(raster: RasterWorld): void {
  raster.roadMask.fill(0)
  raster.blockedMask.fill(0)
}

export function sampleRoadMask(raster: RasterWorld, x: number, z: number): number {
  const { col, row } = worldToPixel(raster, x, z)
  return raster.roadMask[row * raster.width + col]
}

function pointInPolygon(x: number, z: number, polygon: RoadPolygon['points']): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x
    const zi = polygon[i].z
    const xj = polygon[j].x
    const zj = polygon[j].z
    const intersects = ((zi > z) !== (zj > z))
      && (x < ((xj - xi) * (z - zi)) / (zj - zi + Number.EPSILON) + xi)
    if (intersects) inside = !inside
  }
  return inside
}
