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
  const outboundLog: SimulationEvent[] = []
  const unsubscribe = eventEmitter.subscribe((event) => {
    outboundLog.push(event)
  })

  return {
    setCommandSink(sink) {
      commandSink = sink
    },
    handleInboundCommand(command) {
      if (!commandSink) {
        throw new Error('Simulation command sink not ready')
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
