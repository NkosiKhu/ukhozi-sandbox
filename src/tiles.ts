import * as THREE from 'three'

const TILE_SIZE = 512
const MAX_TEX = 8192
const token = import.meta.env.VITE_MAPBOX_TOKEN
// Mapbox satellite @2x — z/x/y order (note: NOT z/y/x like ESRI)
const TILE_URL = (z: number, x: number, y: number) =>
  `https://api.mapbox.com/v4/mapbox.satellite/${z}/${x}/${y}@2x.jpg90?access_token=${token}`

function lonToTileX(lon: number, z: number) {
  return Math.floor(((lon + 180) / 360) * 2 ** z)
}

function latToTileY(lat: number, z: number) {
  const r = (lat * Math.PI) / 180
  return Math.floor(
    ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
  )
}

function tileXToLon(x: number, z: number) {
  return (x / 2 ** z) * 360 - 180
}

function tileYToLat(y: number, z: number) {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
}

export interface TileResult {
  texture: THREE.CanvasTexture
  west: number
  east: number
  north: number
  south: number
}

export async function buildSatelliteTexture(
  minLon: number, maxLon: number,
  minLat: number, maxLat: number,
  zoom = 14
): Promise<TileResult> {
  const xMin = lonToTileX(minLon, zoom)
  const xMax = lonToTileX(maxLon, zoom)
  const yMin = latToTileY(maxLat, zoom)
  const yMax = latToTileY(minLat, zoom)

  const cols = xMax - xMin + 1
  const rows = yMax - yMin + 1

  const rawW = cols * TILE_SIZE
  const rawH = rows * TILE_SIZE

  const canvas = document.createElement('canvas')
  canvas.width = rawW
  canvas.height = rawH
  const ctx = canvas.getContext('2d')!

  await Promise.all(
    Array.from({ length: cols * rows }, (_, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const tx = xMin + col
      const ty = yMin + row
      return new Promise<void>((resolve) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => { ctx.drawImage(img, col * TILE_SIZE, row * TILE_SIZE); resolve() }
        img.onerror = () => resolve()
        img.src = TILE_URL(zoom, tx, ty)
      })
    })
  )

  // downscale if stitched canvas exceeds GPU texture limit
  let source: HTMLCanvasElement = canvas
  if (rawW > MAX_TEX || rawH > MAX_TEX) {
    const scale = Math.min(MAX_TEX / rawW, MAX_TEX / rawH)
    const out = document.createElement('canvas')
    out.width  = Math.floor(rawW * scale)
    out.height = Math.floor(rawH * scale)
    out.getContext('2d')!.drawImage(canvas, 0, 0, out.width, out.height)
    source = out
  }

  return {
    texture: new THREE.CanvasTexture(source),
    west:  tileXToLon(xMin,     zoom),
    east:  tileXToLon(xMax + 1, zoom),
    north: tileYToLat(yMin,     zoom),
    south: tileYToLat(yMax + 1, zoom),
  }
}
