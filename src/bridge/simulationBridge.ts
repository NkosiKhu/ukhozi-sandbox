import type { SimulationCommand } from '../simulation/commands'
import type { SimulationEvent, SimulationEventEmitter } from '../simulation/events'
import type { OrchestratorInboundMessage, OrchestratorOutboundMessage } from '../orchestrator/protocol'

export interface SimulationBridge {
  setCommandSink(sink: (command: SimulationCommand) => void): void
  handleInboundMessage(message: OrchestratorInboundMessage): void
  mapSimulationEvent(event: SimulationEvent): OrchestratorOutboundMessage
  getOutboundLog(): SimulationEvent[]
  dispose(): void
}

export function createSimulationBridge(eventEmitter: SimulationEventEmitter): SimulationBridge {
  let commandSink: ((command: SimulationCommand) => void) | null = null
  const pendingCommands: SimulationCommand[] = []
  const outboundLog: SimulationEvent[] = []
  const unsubscribe = eventEmitter.subscribe((event) => {
    outboundLog.push(event)
  })

  return {
    setCommandSink(sink) {
      commandSink = sink
      for (const command of pendingCommands.splice(0, pendingCommands.length)) {
        commandSink(command)
      }
    },
    handleInboundMessage(message) {
      const command = message.command
      if (!commandSink) {
        pendingCommands.push(command)
        return
      }
      commandSink(command)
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
