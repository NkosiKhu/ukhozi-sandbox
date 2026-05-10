import type { SimulationAgentSnapshot } from '../simulation/world'
import type { WorldObjectiveDataset } from '../world/objectives'

export type HazardType = 'fire' | 'help' | 'debris' | 'unknown'

export interface HazardIdentificationReport {
  type: 'hazard_identified'
  agentId?: string
  hazardType: HazardType
  location: {
    lat: number
    lng: number
  }
}

export interface HazardScoreRecord {
  hazardId: string
  type: 'fire' | 'help' | 'debris'
  identified: boolean
  visited: boolean
  identificationCount: number
}

export interface ConnectivityZoneScoreRecord {
  zoneId: string
  servedIntervals: number
  currentlyServed: boolean
}

export interface ScoreState {
  totalPoints: number
  lastWorldTimeMs: number | null
  lastConnectivityCheckWorldTimeMs: number | null
  hazardRecords: Record<string, HazardScoreRecord>
  connectivityRecords: Record<string, ConnectivityZoneScoreRecord>
}

export interface ScoreEvent {
  reason:
    | 'hazard_identified_correct'
    | 'hazard_identified_unknown'
    | 'hazard_identified_wrong_type'
    | 'hazard_identified_invalid'
    | 'hazard_visited'
    | 'connectivity_interval'
  pointsDelta: number
  worldTimeMs: number | null
  hazardId?: string
  zoneId?: string
  agentId?: string
}

export interface ScoringSnapshot {
  state: ScoreState
  lastEvent: ScoreEvent | null
}

export interface ScoreUpdate {
  event: ScoreEvent
  totalPoints: number
}

export type ScoreListener = (snapshot: ScoringSnapshot) => void

export interface ScoringEngine {
  handleSimulationReady(worldObjectives: WorldObjectiveDataset, worldTimeMs: number, metersPerUnit: number): void
  handleAgentTick(worldTimeMs: number, agents: SimulationAgentSnapshot[]): void
  handleHazardReport(report: HazardIdentificationReport): void
  subscribe(listener: ScoreListener): () => void
  getSnapshot(): ScoringSnapshot
}
