import type { SimulationCommand } from '../simulation/commands'
import type { SimulationEvent } from '../simulation/events'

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

export type OrchestratorInboundMessage = SimulationCommandMessage | SimulationCommandBatchMessage
export type OrchestratorOutboundMessage = SimulationEventMessage
