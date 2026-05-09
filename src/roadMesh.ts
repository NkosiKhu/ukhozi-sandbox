import * as THREE from 'three'
import type { RoadFootprintResult, RoadPolygon, Vec2 } from './types'

interface VertexRef extends Vec2 {
  id: number
}

export interface BuildRoadMeshOptions {
  roadLift: number
  roadDepth: number
  terrainY: (x: number, z: number) => number
}

export function buildRoadMesh(
  footprint: RoadFootprintResult,
  { roadLift, roadDepth, terrainY }: BuildRoadMeshOptions
): THREE.BufferGeometry {
  const topTriangles: VertexRef[][] = []
  const edgeUse = new Map<string, { count: number; a: number; b: number }>()
  const vertices = new Map<number, VertexRef>()
  const vertexByKey = new Map<string, VertexRef>()
  let nextVertexId = 0

  const vertex = (point: Vec2): VertexRef => {
    const key = `${point.x.toFixed(6)},${point.z.toFixed(6)}`
    const existing = vertexByKey.get(key)
    if (existing) return existing
    const created: VertexRef = { id: nextVertexId++, x: point.x, z: point.z }
    vertexByKey.set(key, created)
    vertices.set(created.id, created)
    return created
  }
  const registerEdge = (triangle: VertexRef[]) => {
    for (let i = 0; i < 3; i++) {
      const a = triangle[i].id
      const b = triangle[(i + 1) % 3].id
      const key = a < b ? `${a}:${b}` : `${b}:${a}`
      const current = edgeUse.get(key)
      if (current) {
        current.count += 1
      } else {
        edgeUse.set(key, { count: 1, a, b })
      }
    }
  }
  const polygonArea = (poly: VertexRef[]): number => {
    let area = 0
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      area += a.x * b.z - b.x * a.z
    }
    return area * 0.5
  }
  const addPolygon = (poly: RoadPolygon) => {
    if (poly.points.length < 3) return
    const verts = poly.points.map(vertex)
    const ordered = polygonArea(verts) > 0 ? [...verts].reverse() : verts
    for (let i = 1; i < ordered.length - 1; i++) {
      const tri = [ordered[0], ordered[i], ordered[i + 1]]
      topTriangles.push(tri)
      registerEdge(tri)
    }
  }

  for (const poly of footprint.polygons) addPolygon(poly)

  const yTop = new Map<number, number>()
  const yBottom = new Map<number, number>()
  for (const v of vertices.values()) {
    const top = terrainY(v.x, v.z) + roadLift
    yTop.set(v.id, top)
    yBottom.set(v.id, top - roadDepth)
  }

  const pos: number[] = []
  const pushTri = (a: VertexRef, ay: number, b: VertexRef, by: number, c: VertexRef, cy: number) => {
    pos.push(a.x, ay, a.z, b.x, by, b.z, c.x, cy, c.z)
  }
  const pushQuad = (
    a: VertexRef,
    ay: number,
    b: VertexRef,
    by: number,
    c: VertexRef,
    cy: number,
    d: VertexRef,
    dy: number
  ) => {
    pushTri(a, ay, b, by, c, cy)
    pushTri(a, ay, c, cy, d, dy)
  }

  for (const [a, b, c] of topTriangles) {
    pushTri(a, yTop.get(a.id)!, b, yTop.get(b.id)!, c, yTop.get(c.id)!)
    pushTri(c, yBottom.get(c.id)!, b, yBottom.get(b.id)!, a, yBottom.get(a.id)!)
  }

  for (const edge of edgeUse.values()) {
    if (edge.count !== 1) continue
    const a = vertices.get(edge.a)!
    const b = vertices.get(edge.b)!
    pushQuad(
      a,
      yTop.get(a.id)!,
      b,
      yTop.get(b.id)!,
      b,
      yBottom.get(b.id)!,
      a,
      yBottom.get(a.id)!
    )
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.computeVertexNormals()
  return geom
}
