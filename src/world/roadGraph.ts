import type { FeatureCollection, LineString } from 'geojson'
import type { Projector } from '../project'

export interface RoadGraphNode {
  id: number
  x: number
  z: number
  edges: number[]
}

export interface RoadGraphEdge {
  id: number
  startNodeId: number
  endNodeId: number
  start: { x: number; z: number }
  end: { x: number; z: number }
  midpoint: { x: number; z: number }
  length: number
}

export interface RoadGraph {
  nodes: RoadGraphNode[]
  edges: RoadGraphEdge[]
}

export function buildRoadGraph(roads: FeatureCollection, projector: Projector): RoadGraph {
  const nodeKeyToId = new Map<string, number>()
  const nodes: RoadGraphNode[] = []
  const edges: RoadGraphEdge[] = []

  const ensureNode = (lon: number, lat: number) => {
    const key = `${lon.toFixed(7)},${lat.toFixed(7)}`
    const existingId = nodeKeyToId.get(key)
    if (existingId != null) return existingId
    const projected = projector.project(lon, lat)
    const id = nodes.length
    nodes.push({
      id,
      x: projected.x,
      z: projected.z,
      edges: [],
    })
    nodeKeyToId.set(key, id)
    return id
  }

  for (const feature of roads.features) {
    const geometry = feature.geometry as LineString
    const coords = geometry.coordinates
    for (let index = 0; index < coords.length - 1; index++) {
      const [lonA, latA] = coords[index]
      const [lonB, latB] = coords[index + 1]
      const startNodeId = ensureNode(lonA, latA)
      const endNodeId = ensureNode(lonB, latB)
      const startNode = nodes[startNodeId]
      const endNode = nodes[endNodeId]
      const deltaX = endNode.x - startNode.x
      const deltaZ = endNode.z - startNode.z
      const length = Math.hypot(deltaX, deltaZ)
      if (length < 1e-4) continue

      const edgeId = edges.length
      edges.push({
        id: edgeId,
        startNodeId,
        endNodeId,
        start: { x: startNode.x, z: startNode.z },
        end: { x: endNode.x, z: endNode.z },
        midpoint: {
          x: (startNode.x + endNode.x) * 0.5,
          z: (startNode.z + endNode.z) * 0.5,
        },
        length,
      })
      startNode.edges.push(edgeId)
      endNode.edges.push(edgeId)
    }
  }

  return { nodes, edges }
}

export function findNearestEdge(graph: RoadGraph, x: number, z: number, blockedEdgeIds?: Set<number>): RoadGraphEdge | null {
  let nearest: RoadGraphEdge | null = null
  let nearestDistanceSq = Infinity

  for (const edge of graph.edges) {
    if (blockedEdgeIds?.has(edge.id)) continue
    const candidate = nearestPointOnSegment(edge.start.x, edge.start.z, edge.end.x, edge.end.z, x, z)
    const deltaX = candidate.x - x
    const deltaZ = candidate.z - z
    const distanceSq = deltaX * deltaX + deltaZ * deltaZ
    if (distanceSq >= nearestDistanceSq) continue
    nearestDistanceSq = distanceSq
    nearest = edge
  }

  return nearest
}

export function sampleEdges(graph: RoadGraph, rng: () => number, count: number, excludedEdgeIds?: Set<number>): RoadGraphEdge[] {
  const candidates = graph.edges.filter((edge) => !excludedEdgeIds?.has(edge.id))
  if (candidates.length === 0 || count <= 0) return []
  const pool = candidates.slice()
  const sampled: RoadGraphEdge[] = []
  const limit = Math.min(count, pool.length)

  for (let index = 0; index < limit; index++) {
    const pickIndex = Math.floor(rng() * pool.length)
    sampled.push(pool[pickIndex])
    pool.splice(pickIndex, 1)
  }

  return sampled
}

export function findShortestPathEdges(
  graph: RoadGraph,
  startEdgeId: number,
  targetEdgeId: number,
  blockedEdgeIds?: Set<number>
): number[] | null {
  if (blockedEdgeIds?.has(startEdgeId) || blockedEdgeIds?.has(targetEdgeId)) return null

  const startEdge = graph.edges[startEdgeId]
  const targetEdge = graph.edges[targetEdgeId]
  const candidatePaths = [
    findShortestPathNodes(graph, startEdge.startNodeId, targetEdge.startNodeId, blockedEdgeIds),
    findShortestPathNodes(graph, startEdge.startNodeId, targetEdge.endNodeId, blockedEdgeIds),
    findShortestPathNodes(graph, startEdge.endNodeId, targetEdge.startNodeId, blockedEdgeIds),
    findShortestPathNodes(graph, startEdge.endNodeId, targetEdge.endNodeId, blockedEdgeIds),
  ].filter((value): value is number[] => value != null)

  if (candidatePaths.length === 0) return null

  let bestPath = candidatePaths[0]
  let bestLength = pathLength(graph, bestPath)
  for (const candidate of candidatePaths.slice(1)) {
    const candidateLength = pathLength(graph, candidate)
    if (candidateLength < bestLength) {
      bestLength = candidateLength
      bestPath = candidate
    }
  }

  return bestPath
}

function findShortestPathNodes(
  graph: RoadGraph,
  startNodeId: number,
  targetNodeId: number,
  blockedEdgeIds?: Set<number>
): number[] | null {
  const nodeCount = graph.nodes.length
  const distances = new Array<number>(nodeCount).fill(Infinity)
  const previousNode = new Array<number>(nodeCount).fill(-1)
  const previousEdge = new Array<number>(nodeCount).fill(-1)
  const visited = new Array<boolean>(nodeCount).fill(false)
  distances[startNodeId] = 0

  while (true) {
    let currentNodeId = -1
    let currentDistance = Infinity
    for (let index = 0; index < nodeCount; index++) {
      if (visited[index]) continue
      if (distances[index] >= currentDistance) continue
      currentDistance = distances[index]
      currentNodeId = index
    }

    if (currentNodeId === -1) break
    if (currentNodeId === targetNodeId) break
    visited[currentNodeId] = true

    for (const edgeId of graph.nodes[currentNodeId].edges) {
      if (blockedEdgeIds?.has(edgeId)) continue
      const edge = graph.edges[edgeId]
      const nextNodeId = edge.startNodeId === currentNodeId ? edge.endNodeId : edge.startNodeId
      if (visited[nextNodeId]) continue
      const candidateDistance = distances[currentNodeId] + edge.length
      if (candidateDistance >= distances[nextNodeId]) continue
      distances[nextNodeId] = candidateDistance
      previousNode[nextNodeId] = currentNodeId
      previousEdge[nextNodeId] = edgeId
    }
  }

  if (!Number.isFinite(distances[targetNodeId])) return null

  const path: number[] = []
  let currentNodeId = targetNodeId
  while (currentNodeId !== startNodeId) {
    const edgeId = previousEdge[currentNodeId]
    if (edgeId === -1) return null
    path.push(edgeId)
    currentNodeId = previousNode[currentNodeId]
  }

  path.reverse()
  return path
}

function pathLength(graph: RoadGraph, edgeIds: number[]): number {
  let total = 0
  for (const edgeId of edgeIds) total += graph.edges[edgeId].length
  return total
}

function nearestPointOnSegment(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const deltaX = bx - ax
  const deltaZ = bz - az
  const lengthSq = deltaX * deltaX + deltaZ * deltaZ
  if (lengthSq <= 1e-8) return { x: ax, z: az }
  const t = Math.max(0, Math.min(1, ((px - ax) * deltaX + (pz - az) * deltaZ) / lengthSq))
  return {
    x: ax + deltaX * t,
    z: az + deltaZ * t,
  }
}
