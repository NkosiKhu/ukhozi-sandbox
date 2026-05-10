import type { SimulationCommand } from '../simulation/commands'
import type { SimulationEvent } from '../simulation/events'
import type { HazardIdentificationReport, ScoreUpdate } from '../scoring/types'

export interface SimulationEventMessage {
  kind: 'simulation_event'
  event: SimulationEvent
}

export interface SimulationCommandMessage {
  kind: 'simulation_command'
  command: SimulationCommand
}

export interface SimulationCommandBatchMessage {
  kind: 'simulation_command_batch'
  commands: SimulationCommand[]
}

export interface ScoringReportMessage {
  kind: 'scoring_report'
  report: HazardIdentificationReport
}

export interface ScoreUpdateMessage {
  kind: 'score_update'
  update: ScoreUpdate
}

export type OrchestratorInboundMessage = SimulationCommandMessage | SimulationCommandBatchMessage | ScoringReportMessage
export type OrchestratorOutboundMessage = SimulationEventMessage | ScoreUpdateMessage

export function isSimulationCommandMessage(
  message: OrchestratorInboundMessage
): message is SimulationCommandMessage | SimulationCommandBatchMessage {
  return message.kind === 'simulation_command' || message.kind === 'simulation_command_batch'
}

export type { HazardType } from '../scoring/types'
