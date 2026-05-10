import type { Projector } from '../project'
import { createRng } from '../seed'
import type { RoadGraph } from './roadGraph'
import type { CommandCenterObjective } from './objectives'

export function generateCommandCenter(
  graph: RoadGraph,
  projector: Projector,
  seed: number
): CommandCenterObjective {
  const rng = createRng(seed ^ 0xA511E9B3)
  const edge = graph.edges[Math.floor(rng() * graph.edges.length)]
  const geo = projector.unproject(edge.midpoint.x, edge.midpoint.z)

  return {
    id: 'command-center',
    edgeId: edge.id,
    worldPosition: {
      x: edge.midpoint.x,
      y: 0,
      z: edge.midpoint.z,
    },
    geoPosition: {
      lat: geo.lat,
      lng: geo.lon,
      alt: 0,
    },
  }
}
