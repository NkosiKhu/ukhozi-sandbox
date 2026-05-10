import type { Projector } from '../project'
import { createRng } from '../seed'
import type { ConnectivityZoneObjective, ObjectiveGenerationConfig } from './objectives'
import type { RoadGraph } from './roadGraph'

export function generateConnectivityZones(
  graph: RoadGraph,
  projector: Projector,
  seed: number,
  metersPerUnit: number,
  config: ObjectiveGenerationConfig
): ConnectivityZoneObjective[] {
  const rng = createRng(seed ^ 0x51C0F15D)
  const zones: ConnectivityZoneObjective[] = []
  const radius = config.connectivityZoneRadiusM / metersPerUnit
  const renderHeight = config.connectivityZoneHeightM / metersPerUnit
  const pool = graph.edges.slice()

  for (let index = 0; index < config.connectivityZoneCount && pool.length > 0; index++) {
    const edgeIndex = Math.floor(rng() * pool.length)
    const edge = pool[edgeIndex]
    pool.splice(edgeIndex, 1)
    const geo = projector.unproject(edge.midpoint.x, edge.midpoint.z)
    zones.push({
      id: `connectivity-zone-${index}`,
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
      radius,
      radiusM: config.connectivityZoneRadiusM,
      renderHeight,
    })
  }

  return zones
}
