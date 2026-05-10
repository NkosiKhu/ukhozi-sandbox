import type { SimulationAgentSnapshot } from '../simulation/world'
import type {
  BuildingHazardObjective,
  ConnectivityZoneObjective,
  RoadHazardObjective,
  WorldObjectiveDataset,
} from '../world/objectives'
import {
  CONNECTIVITY_CHECK_INTERVAL_MS,
  CONNECTIVITY_COMMAND_LINK_M,
  CONNECTIVITY_INTERVAL_POINTS,
  CONNECTIVITY_LINK_DISTANCE_M,
  CONNECTIVITY_SERVICE_RADIUS_M,
  HAZARD_VISIT_POINTS,
  IDENTIFICATION_POINTS,
  INVALID_REPORT_PENALTY,
  WRONG_TYPE_POINTS,
} from './rules'
import type {
  ConnectivityZoneScoreRecord,
  HazardIdentificationReport,
  HazardScoreRecord,
  ScoreEvent,
  ScoreListener,
  ScoreState,
  ScoringEngine,
  ScoringSnapshot,
} from './types'

type ScoredHazard = BuildingHazardObjective | RoadHazardObjective
type DroneAgentSnapshot = SimulationAgentSnapshot & {
  modality: 'fixed_wing' | 'quadcopter'
}

export function createScoringEngine(metersPerUnit: number): ScoringEngine {
  const listeners = new Set<ScoreListener>()
  let objectives: WorldObjectiveDataset | null = null
  let activeMetersPerUnit = metersPerUnit
  let state: ScoreState = {
    totalPoints: 0,
    lastWorldTimeMs: null,
    lastConnectivityCheckWorldTimeMs: null,
    hazardRecords: {},
    connectivityRecords: {},
  }
  let lastEvent: ScoreEvent | null = null

  const emit = () => {
    const snapshot = getSnapshot()
    for (const listener of listeners) listener(snapshot)
  }

  const getSnapshot = (): ScoringSnapshot => ({
    state: {
      ...state,
      hazardRecords: { ...state.hazardRecords },
      connectivityRecords: { ...state.connectivityRecords },
    },
    lastEvent,
  })

  const applyScore = (event: ScoreEvent) => {
    state = {
      ...state,
      totalPoints: state.totalPoints + event.pointsDelta,
    }
    lastEvent = event
    emit()
  }

  return {
    handleSimulationReady(worldObjectives, worldTimeMs, metersPerUnit) {
      objectives = worldObjectives
      activeMetersPerUnit = metersPerUnit
      state = {
        totalPoints: 0,
        lastWorldTimeMs: worldTimeMs,
        lastConnectivityCheckWorldTimeMs: null,
        hazardRecords: Object.fromEntries(getAllHazards(worldObjectives).map((hazard) => [
          hazard.id,
          {
            hazardId: hazard.id,
            type: hazard.type,
            identified: false,
            visited: false,
            identificationCount: 0,
          } satisfies HazardScoreRecord,
        ])),
        connectivityRecords: Object.fromEntries(worldObjectives.connectivityZones.map((zone) => [
          zone.id,
          {
            zoneId: zone.id,
            servedIntervals: 0,
            currentlyServed: false,
          } satisfies ConnectivityZoneScoreRecord,
        ])),
      }
      lastEvent = null
      emit()
    },
    handleAgentTick(worldTimeMs, agents) {
      state = {
        ...state,
        lastWorldTimeMs: worldTimeMs,
      }
      if (!objectives) return

      for (const hazard of getAllHazards(objectives)) {
        const record = state.hazardRecords[hazard.id]
        if (!record || record.visited) continue
        const matchingGroundAgent = agents.find((agent) => isGroundAgent(agent) && isWithinHazardRadius(agent, hazard))
        if (!matchingGroundAgent) continue
        state = {
          ...state,
          hazardRecords: {
            ...state.hazardRecords,
            [hazard.id]: {
              ...record,
              visited: true,
            },
          },
        }
        applyScore({
          reason: 'hazard_visited',
          pointsDelta: HAZARD_VISIT_POINTS,
          worldTimeMs,
          hazardId: hazard.id,
          agentId: matchingGroundAgent.id,
        })
      }

      const lastCheck = state.lastConnectivityCheckWorldTimeMs
      if (lastCheck != null && worldTimeMs - lastCheck < CONNECTIVITY_CHECK_INTERVAL_MS) return
      runConnectivityCheck(worldTimeMs, agents)
    },
    handleHazardReport(report) {
      if (!objectives) return
      const matchingHazard = matchHazardByReport(objectives, report)
      if (!matchingHazard) {
        applyScore({
          reason: 'hazard_identified_invalid',
          pointsDelta: INVALID_REPORT_PENALTY,
          worldTimeMs: state.lastWorldTimeMs,
          agentId: report.agentId,
        })
        return
      }

      const record = state.hazardRecords[matchingHazard.id]
      state = {
        ...state,
        hazardRecords: {
          ...state.hazardRecords,
          [matchingHazard.id]: {
            ...record,
            identified: true,
            identificationCount: record.identificationCount + 1,
          },
        },
      }

      if (report.hazardType === 'unknown') {
        applyScore({
          reason: 'hazard_identified_unknown',
          pointsDelta: IDENTIFICATION_POINTS.unknown,
          worldTimeMs: state.lastWorldTimeMs,
          hazardId: matchingHazard.id,
          agentId: report.agentId,
        })
        return
      }

      if (report.hazardType === matchingHazard.type) {
        applyScore({
          reason: 'hazard_identified_correct',
          pointsDelta: IDENTIFICATION_POINTS[report.hazardType],
          worldTimeMs: state.lastWorldTimeMs,
          hazardId: matchingHazard.id,
          agentId: report.agentId,
        })
        return
      }

      applyScore({
        reason: 'hazard_identified_wrong_type',
        pointsDelta: WRONG_TYPE_POINTS,
        worldTimeMs: state.lastWorldTimeMs,
        hazardId: matchingHazard.id,
        agentId: report.agentId,
      })
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot,
  }

  function runConnectivityCheck(worldTimeMs: number, agents: SimulationAgentSnapshot[]) {
    if (!objectives) return
    const drones = agents.filter(isDroneAgent)
    const seededAgents = drones.filter((agent) => distanceToPoint(agent.position.x, agent.position.z, objectives!.commandCenter.worldPosition.x, objectives!.commandCenter.worldPosition.z) <= CONNECTIVITY_COMMAND_LINK_M / activeMetersPerUnit)
    const connectedIds = new Set<string>(seededAgents.map((agent) => agent.id))
    const frontier = seededAgents.slice()

    while (frontier.length > 0) {
      const current = frontier.shift()!
      for (const candidate of drones) {
        if (connectedIds.has(candidate.id)) continue
        const thresholdM = Math.min(
          CONNECTIVITY_LINK_DISTANCE_M[current.modality],
          CONNECTIVITY_LINK_DISTANCE_M[candidate.modality]
        )
        if (distanceToPoint(current.position.x, current.position.z, candidate.position.x, candidate.position.z) > thresholdM / activeMetersPerUnit) continue
        connectedIds.add(candidate.id)
        frontier.push(candidate)
      }
    }

    let connectivityAwarded = false
    const connectivityRecords = { ...state.connectivityRecords }
    for (const zone of objectives.connectivityZones) {
      const served = drones.some((agent) => connectedIds.has(agent.id) && isZoneCovered(agent, zone, activeMetersPerUnit))
      const record = connectivityRecords[zone.id]
      connectivityRecords[zone.id] = {
        ...record,
        currentlyServed: served,
        servedIntervals: served ? record.servedIntervals + 1 : record.servedIntervals,
      }
      if (!served) continue
      connectivityAwarded = true
      applyScore({
        reason: 'connectivity_interval',
        pointsDelta: CONNECTIVITY_INTERVAL_POINTS,
        worldTimeMs,
        zoneId: zone.id,
      })
    }

    state = {
      ...state,
      connectivityRecords,
      lastConnectivityCheckWorldTimeMs: worldTimeMs,
    }
    if (!connectivityAwarded) {
      emit()
    }
  }
}

function getAllHazards(objectives: WorldObjectiveDataset): ScoredHazard[] {
  return [...objectives.buildingHazards, ...objectives.roadHazards]
}

function matchHazardByReport(objectives: WorldObjectiveDataset, report: HazardIdentificationReport): ScoredHazard | null {
  let best: ScoredHazard | null = null
  let bestDistance = Infinity
  for (const hazard of getAllHazards(objectives)) {
    const distance = distanceLatLngMeters(
      report.location.lat,
      report.location.lng,
      hazard.geoPosition.lat,
      hazard.geoPosition.lng
    )
    if (distance > hazard.radiusM || distance >= bestDistance) continue
    best = hazard
    bestDistance = distance
  }
  return best
}

function isWithinHazardRadius(agent: SimulationAgentSnapshot, hazard: ScoredHazard): boolean {
  return distanceToPoint(agent.position.x, agent.position.z, hazard.worldPosition.x, hazard.worldPosition.z) <= hazard.radius
}

function isZoneCovered(agent: SimulationAgentSnapshot, zone: ConnectivityZoneObjective, metersPerUnit: number): boolean {
  return distanceToPoint(agent.position.x, agent.position.z, zone.worldPosition.x, zone.worldPosition.z)
    <= zone.radius + CONNECTIVITY_SERVICE_RADIUS_M / metersPerUnit
}

function isGroundAgent(_agent: SimulationAgentSnapshot): boolean {
  return false
}

function isDroneAgent(agent: SimulationAgentSnapshot): agent is DroneAgentSnapshot {
  return agent.modality === 'fixed_wing' || agent.modality === 'quadcopter'
}

function distanceToPoint(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz)
}

function distanceLatLngMeters(latA: number, lngA: number, latB: number, lngB: number): number {
  const earthRadiusM = 6_371_000
  const dLat = toRadians(latB - latA)
  const dLng = toRadians(lngB - lngA)
  const a = Math.sin(dLat * 0.5) ** 2
    + Math.cos(toRadians(latA)) * Math.cos(toRadians(latB)) * Math.sin(dLng * 0.5) ** 2
  return 2 * earthRadiusM * Math.asin(Math.sqrt(a))
}

function toRadians(value: number): number {
  return value * Math.PI / 180
}
