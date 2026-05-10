import type { DroneSnapshot, LidarPoint, SensorManifest, SensorOrientation } from '../sensors/types'
import type { SimulationTickResult } from './world'
import type { WorldObjectiveDataset } from '../world/objectives'
import type { RoadGraph } from '../world/roadGraph'

export type SimulationEvent =
  | {
      type: 'simulation_ready'
      worldTimeMs: number
      suggestedSpawn?: {
        lat: number
        lng: number
        alt: number
    }
      worldObjectives?: WorldObjectiveDataset
      roadGraph?: RoadGraph
      metersPerUnit?: number
    }
  | {
      type: 'agent_spawned'
      worldTimeMs: number
      agentId: string
      modality: 'quadcopter' | 'fixed_wing' | 'agv'
      sensors: SensorManifest[]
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
      orientation: SensorOrientation
      payload: {
        snapshot: DroneSnapshot
      }
    }
  | {
      type: 'sensor_capture'
      worldTimeMs: number
      agentId: string
      sensorId: string
      sensorType: 'lidar'
      orientation: SensorOrientation
      payload: {
        points: LidarPoint[]
      }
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
