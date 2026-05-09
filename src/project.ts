export interface BBox {
  minLon: number; maxLon: number
  minLat: number; maxLat: number
}

export interface Projector {
  project(lon: number, lat: number): { x: number; z: number }
  unproject(x: number, z: number): { lon: number; lat: number }
  worldSize: number
  metersPerUnit: number
  bbox: BBox
}

export function makeProjector(features: GeoJSON.Feature[]): Projector {
  let minLon = Infinity, maxLon = -Infinity
  let minLat = Infinity, maxLat = -Infinity

  for (const f of features) {
    const coords = (f.geometry as GeoJSON.LineString).coordinates
    for (const [lon, lat] of coords) {
      if (lon < minLon) minLon = lon
      if (lon > maxLon) maxLon = lon
      if (lat < minLat) minLat = lat
      if (lat > maxLat) maxLat = lat
    }
  }

  const cx = (minLon + maxLon) / 2
  const cy = (minLat + maxLat) / 2
  const cosLat = Math.cos((cy * Math.PI) / 180)

  const spanLon = (maxLon - minLon) * cosLat
  const spanLat = maxLat - minLat
  const span = Math.max(spanLon, spanLat)
  const worldSize = 560
  const scale = worldSize / span

  return {
    project(lon: number, lat: number) {
      return {
        x: (lon - cx) * cosLat * scale,
        z: -(lat - cy) * scale,
      }
    },
    unproject(x: number, z: number) {
      return {
        lon: cx + x / (cosLat * scale),
        lat: cy - z / scale,
      }
    },
    worldSize,
    metersPerUnit: 111_111 / scale,
    bbox: { minLon, maxLon, minLat, maxLat },
  }
}
