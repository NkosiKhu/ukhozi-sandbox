import type { Projector } from '../project'
import { createRng } from '../seed'
import type { BuildingInstance } from '../types'
import type {
  BuildingHazardObjective,
  ObjectiveGenerationConfig,
  RoadHazardObjective,
} from './objectives'
import type { CommandCenterObjective } from './objectives'
import { sampleEdges, type RoadGraph } from './roadGraph'

const FIRE_DIRECTIONS = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 },
] as const

export function generateBuildingHazards(
  buildings: BuildingInstance[],
  projector: Projector,
  seed: number,
  metersPerUnit: number,
  config: ObjectiveGenerationConfig
): BuildingHazardObjective[] {
  const rng = createRng(seed ^ 0xF173BEEF)
  const buildingRadius = config.buildingHazardRadiusM / metersPerUnit
  const fireCandidates: Array<{
    building: BuildingInstance
    stackLevel: number
  }> = []
  const helpCandidates: BuildingInstance[] = []
  const hazards: BuildingHazardObjective[] = []

  for (const building of buildings) {
    for (let stackLevel = 0; stackLevel < building.stackCount; stackLevel++) {
      fireCandidates.push({ building, stackLevel })
    }
    helpCandidates.push(building)
  }

  const fireCount = Math.min(fireCandidates.length, Math.round(fireCandidates.length * config.fireRatePerBlock))
  for (const candidate of sampleCandidates(fireCandidates, rng, fireCount)) {
    const { building, stackLevel } = candidate
    const direction = FIRE_DIRECTIONS[Math.floor(rng() * FIRE_DIRECTIONS.length)]
    const offset = Math.min(building.width, building.depth) * 0.35
    const y = stackLevel * building.moduleHeight + building.moduleHeight * 0.5
    const x = building.x + direction.x * offset
    const z = building.z + direction.z * offset
    const geo = projector.unproject(x, z)
    hazards.push({
      id: `fire-${building.id}-${stackLevel}`,
      type: 'fire',
      buildingId: building.id,
      buildingVariant: building.variant,
      stackLevel,
      worldPosition: { x, y, z },
      geoPosition: {
        lat: geo.lat,
        lng: geo.lon,
        alt: y * metersPerUnit,
      },
      radius: buildingRadius,
      radiusM: config.buildingHazardRadiusM,
    })
  }

  const helpCount = Math.min(helpCandidates.length, Math.round(helpCandidates.length * config.helpRatePerBuilding))
  for (const building of sampleCandidates(helpCandidates, rng, helpCount)) {
    const stackLevel = building.stackCount - 1
    const y = building.stackCount * building.moduleHeight
    const geo = projector.unproject(building.x, building.z)
    hazards.push({
      id: `help-${building.id}`,
      type: 'help',
      buildingId: building.id,
      buildingVariant: building.variant,
      stackLevel,
      worldPosition: {
        x: building.x,
        y,
        z: building.z,
      },
      geoPosition: {
        lat: geo.lat,
        lng: geo.lon,
        alt: y * metersPerUnit,
      },
      radius: buildingRadius,
      radiusM: config.buildingHazardRadiusM,
    })
  }

  console.log('[hazards] buildingHazards counts', {
    buildings: buildings.length,
    fireCandidates: fireCandidates.length,
    fireRatePerBlock: config.fireRatePerBlock,
    fireCount,
    helpCandidates: helpCandidates.length,
    helpRatePerBuilding: config.helpRatePerBuilding,
    helpCount,
    totalHazards: hazards.length,
  })

  return hazards
}

export function generateRoadHazards(
  graph: RoadGraph,
  projector: Projector,
  _commandCenter: CommandCenterObjective,
  buildingHazards: BuildingHazardObjective[],
  seed: number,
  metersPerUnit: number,
  config: ObjectiveGenerationConfig
): RoadHazardObjective[] {
  const rng = createRng(seed ^ 0xD3815BAD)
  const selectedEdgeIds = new Set<number>()
  const desiredDebrisCount = Math.round(graph.edges.length * config.extraDebrisRate)
  const biasDistance = config.debrisHazardBiasDistanceM / metersPerUnit
  const biasedTargetCount = Math.min(
    desiredDebrisCount,
    Math.round(desiredDebrisCount * config.debrisHazardBiasRate)
  )

  const nearbyHazardEdges = graph.edges.filter((edge) =>
    buildingHazards.some((hazard) =>
      distanceToPoint(edge.midpoint.x, edge.midpoint.z, hazard.worldPosition.x, hazard.worldPosition.z) <= biasDistance
    )
  )

  for (const edge of sampleCandidateEdges(nearbyHazardEdges, rng, biasedTargetCount)) {
    selectedEdgeIds.add(edge.id)
  }

  const extraDebrisCount = Math.max(0, desiredDebrisCount - selectedEdgeIds.size)
  for (const edge of sampleEdges(graph, rng, extraDebrisCount, selectedEdgeIds)) {
    selectedEdgeIds.add(edge.id)
  }

  return [...selectedEdgeIds]
    .sort((left, right) => left - right)
    .map((edgeId, index) => {
      const edge = graph.edges[edgeId]
      const geo = projector.unproject(edge.midpoint.x, edge.midpoint.z)
      return {
        id: `debris-${index}`,
        type: 'debris',
        edgeId,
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
        radius: config.debrisRadiusM / metersPerUnit,
        radiusM: config.debrisRadiusM,
      }
    })
}

function sampleCandidates<T>(candidates: T[], rng: () => number, count: number): T[] {
  if (count <= 0 || candidates.length === 0) return []
  const pool = candidates.slice()
  const sampled: T[] = []
  const limit = Math.min(count, pool.length)

  for (let index = 0; index < limit; index++) {
    const candidateIndex = Math.floor(rng() * pool.length)
    sampled.push(pool[candidateIndex])
    pool.splice(candidateIndex, 1)
  }

  return sampled
}

function sampleCandidateEdges<T extends { id: number }>(candidates: T[], rng: () => number, count: number): T[] {
  return sampleCandidates(candidates, rng, count)
}

function distanceToPoint(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz)
}
