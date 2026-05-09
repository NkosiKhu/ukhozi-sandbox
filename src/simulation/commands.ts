import type { AgentModality, WaypointPosition } from './types'

export interface SpawnAgentCommand {
  type: 'spawn_agent'
  agentId?: string
  modality: AgentModality
  start: WaypointPosition
  speed?: number
  waypoints?: WaypointPosition[]
  sensorConfig?: {
    camera?: {
      panDeg?: number
      tiltDeg?: number
      captureIntervalMs?: number
    }
  }
}

export interface SetWaypointsCommand {
  type: 'set_waypoints'
  agentId: string
  waypoints: WaypointPosition[]
}

export interface SetSensorOrientationCommand {
  type: 'set_sensor_orientation'
  agentId: string
  sensorId: string
  panDeg: number
  tiltDeg: number
}

export type SimulationCommand =
  | SpawnAgentCommand
  | SetWaypointsCommand
  | SetSensorOrientationCommand
