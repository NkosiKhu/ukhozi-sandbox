import type { SimulationCommand } from '../simulation/commands'
import type { SimulationEvent, SimulationEventEmitter } from '../simulation/events'
import { isSimulationCommandMessage, type OrchestratorInboundMessage, type OrchestratorOutboundMessage } from '../orchestrator/protocol'

export interface SimulationBridge {
  setCommandSink(sink: (commands: SimulationCommand[]) => void): void
  handleInboundMessage(message: OrchestratorInboundMessage): void
  mapSimulationEvent(event: SimulationEvent): OrchestratorOutboundMessage
  getOutboundLog(): SimulationEvent[]
  dispose(): void
}

export function createSimulationBridge(eventEmitter: SimulationEventEmitter): SimulationBridge {
  let commandSink: ((commands: SimulationCommand[]) => void) | null = null
  const pendingCommands: SimulationCommand[] = []
  const outboundLog: SimulationEvent[] = []
  const unsubscribe = eventEmitter.subscribe((event) => {
    outboundLog.push(event)
  })

  return {
    setCommandSink(sink) {
      commandSink = sink
      if (pendingCommands.length > 0) {
        commandSink(pendingCommands.splice(0, pendingCommands.length))
      }
    },
    handleInboundMessage(message) {
      if (!isSimulationCommandMessage(message)) return
      const commands = message.kind === 'simulation_command_batch' ? message.commands : [message.command]
      if (!commandSink) {
        pendingCommands.push(...commands)
        return
      }
      commandSink(commands)
    },
    mapSimulationEvent(event) {
      return {
        kind: 'simulation_event',
        event,
      }
    },
    getOutboundLog() {
      return [...outboundLog]
    },
    dispose() {
      unsubscribe()
    },
  }
}
