import type { AgentModality, GeoPosition } from './types'

export interface SpawnAgentCommand {
  type: 'spawn_agent'
  agentId?: string
  modality: AgentModality
  start: GeoPosition
  speed?: number
  headingDeg?: number
  pitchDeg?: number
  rollDeg?: number
  waypoints?: GeoPosition[]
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
  waypoints: GeoPosition[]
}

export interface SetSensorOrientationCommand {
  type: 'set_sensor_orientation'
  agentId: string
  sensorId: string
  panDeg: number
  tiltDeg: number
}

export interface SetFixedWingControlsCommand {
  type: 'set_fixed_wing_controls'
  agentId: string
  aileron?: number
  elevator?: number
  rudder?: number
  throttle?: number
}

export type SimulationCommand =
  | SpawnAgentCommand
  | SetWaypointsCommand
  | SetSensorOrientationCommand
  | SetFixedWingControlsCommand
