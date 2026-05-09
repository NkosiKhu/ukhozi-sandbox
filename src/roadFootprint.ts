import type { FeatureCollection, LineString } from 'geojson'
import type { Projector } from './project'
import type { RoadFootprintResult, RoadPolygon, Vec2 } from './types'

interface NodeRef {
  x: number
  z: number
  edges: NodeEdge[]
}

interface NodeEdge {
  segIdx: number
  isAtA: boolean
  angle: number
}

interface RawSegment {
  aKey: string
  bKey: string
  ax: number
  az: number
  bx: number
  bz: number
  dx: number
  dz: number
  len: number
}

interface EndVerts {
  L: Vec2
  R: Vec2
}

interface SurfaceSegment {
  A: EndVerts
  B: EndVerts
}

export interface RoadFootprintOptions {
  roadWidth: number
  intersectionInset: number
}

export function buildRoadFootprint(
  gj: FeatureCollection,
  proj: Projector,
  { roadWidth, intersectionInset }: RoadFootprintOptions
): RoadFootprintResult {
  const halfWidth = roadWidth / 2
  const rawSegments: RawSegment[] = []
  const nodeMap = new Map<string, NodeRef>()
  const polygons: RoadPolygon[] = []
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity

  const nodeKey = (lon: number, lat: number) => `${lon.toFixed(7)},${lat.toFixed(7)}`
  const point = (x: number, z: number): Vec2 => {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z)
    maxZ = Math.max(maxZ, z)
    return { x, z }
  }
  const ensureNode = (key: string, x: number, z: number): NodeRef => {
    const existing = nodeMap.get(key)
    if (existing) return existing
    const created: NodeRef = { x, z, edges: [] }
    nodeMap.set(key, created)
    return created
  }

  for (const feature of gj.features) {
    const coords = (feature.geometry as LineString).coordinates
    for (let i = 0; i < coords.length - 1; i++) {
      const [lonA, latA] = coords[i]
      const [lonB, latB] = coords[i + 1]
      const a = proj.project(lonA, latA)
      const b = proj.project(lonB, latB)
      const dx = b.x - a.x
      const dz = b.z - a.z
      const len = Math.hypot(dx, dz)
      if (len < 1e-4) continue

      const segIdx = rawSegments.length
      rawSegments.push({
        aKey: nodeKey(lonA, latA),
        bKey: nodeKey(lonB, latB),
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        dx: dx / len,
        dz: dz / len,
        len,
      })

      ensureNode(rawSegments[segIdx].aKey, a.x, a.z).edges.push({
        segIdx,
        isAtA: true,
        angle: Math.atan2(rawSegments[segIdx].dz, rawSegments[segIdx].dx),
      })
      ensureNode(rawSegments[segIdx].bKey, b.x, b.z).edges.push({
        segIdx,
        isAtA: false,
        angle: Math.atan2(-rawSegments[segIdx].dz, -rawSegments[segIdx].dx),
      })
    }
  }

  const surfaceSegments: SurfaceSegment[] = rawSegments.map((seg) => {
    const aDegree = nodeMap.get(seg.aKey)?.edges.length ?? 0
    const bDegree = nodeMap.get(seg.bKey)?.edges.length ?? 0

    let trimA = aDegree > 1 ? intersectionInset : 0
    let trimB = bDegree > 1 ? intersectionInset : 0
    const maxTrim = Math.max(0, seg.len - 1e-3)
    if (trimA + trimB > maxTrim && trimA + trimB > 0) {
      const scale = maxTrim / (trimA + trimB)
      trimA *= scale
      trimB *= scale
    }

    const ax = seg.ax + seg.dx * trimA
    const az = seg.az + seg.dz * trimA
    const bx = seg.bx - seg.dx * trimB
    const bz = seg.bz - seg.dz * trimB
    const rx = -seg.dz * halfWidth
    const rz = seg.dx * halfWidth

    return {
      A: {
        L: point(ax - rx, az - rz),
        R: point(ax + rx, az + rz),
      },
      B: {
        L: point(bx - rx, bz - rz),
        R: point(bx + rx, bz + rz),
      },
    }
  })

  for (const seg of surfaceSegments) {
    polygons.push({ points: [seg.A.L, seg.B.L, seg.B.R, seg.A.R] })
  }

  for (const node of nodeMap.values()) {
    if (node.edges.length < 2) continue

    const corners = node.edges
      .slice()
      .sort((a, b) => a.angle - b.angle)
      .flatMap(({ segIdx, isAtA }) => {
        const end = isAtA ? surfaceSegments[segIdx].A : surfaceSegments[segIdx].B
        return [end.L, end.R]
      })
      .sort((a, b) => Math.atan2(a.z - node.z, a.x - node.x) - Math.atan2(b.z - node.z, b.x - node.x))

    polygons.push({ points: corners })
  }

  return {
    polygons,
    minX,
    maxX,
    minZ,
    maxZ,
  }
}
