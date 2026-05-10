import type { SensorManifest } from '../sensors/types'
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
  sensors: SensorManifest[]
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

export interface SetAgvControlsCommand {
  type: 'set_agv_controls'
  agentId: string
  throttle?: number
  steering?: number
  brake?: boolean
}

export interface SetDebugMarkerCommand {
  type: 'set_debug_marker'
  markerId: string
  position: {
    x: number
    y: number
    z: number
  }
  color?: number
  radius?: number
}

export type SimulationCommand =
  | SpawnAgentCommand
  | SetWaypointsCommand
  | SetSensorOrientationCommand
  | SetFixedWingControlsCommand
  | SetAgvControlsCommand
  | SetDebugMarkerCommand
