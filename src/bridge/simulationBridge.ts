import type { SimulationCommand } from '../simulation/commands'
import type { SimulationEvent, SimulationEventEmitter } from '../simulation/events'

export interface SimulationBridge {
  setCommandSink(sink: (command: SimulationCommand) => void): void
  handleInboundCommand(command: SimulationCommand): void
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
    handleInboundCommand(command) {
      if (!commandSink) {
        pendingCommands.push(command)
        return
      }
      commandSink(command)
    },
    getOutboundLog() {
      return [...outboundLog]
    },
    dispose() {
      unsubscribe()
    },
  }
}
