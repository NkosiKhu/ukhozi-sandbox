import type { DroneSnapshot } from '../sensors/types'
import type { GeoPosition } from './types'
import type { SimulationTickResult } from './world'

export type SimulationEvent =
  | {
      type: 'simulation_ready'
      worldTimeMs: number
      suggestedSpawn?: GeoPosition
    }
  | {
      type: 'agent_spawned'
      worldTimeMs: number
      agentId: string
      modality: 'quadcopter' | 'fixed_wing'
    }
  | {
      type: 'agent_tick'
      snapshot: SimulationTickResult
    }
  | {
      type: 'sensor_capture'
      worldTimeMs: number
      agentId: string
      sensorId: string
      sensorType: 'camera'
      snapshot: DroneSnapshot
    }
  | {
      type: 'error'
      message: string
    }

export type SimulationEventListener = (event: SimulationEvent) => void

export interface SimulationEventEmitter {
  emit(event: SimulationEvent): void
  subscribe(listener: SimulationEventListener): () => void
}

export function createSimulationEventEmitter(): SimulationEventEmitter {
  const listeners = new Set<SimulationEventListener>()

  return {
    emit(event) {
      for (const listener of listeners) listener(event)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
