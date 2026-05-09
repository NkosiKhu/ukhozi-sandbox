export type AgentModality = 'fixed_wing' | 'quadcopter' | 'tank'

export type AgentLifecycle = 'spawned' | 'active' | 'dead'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface GeoPosition {
  lat: number
  lng: number
  alt: number
}

export interface Orientation {
  yaw: number
  pitch: number
  roll: number
}

export interface WaypointPosition extends Vec3 {}

export interface SensorComponent {
  id: string
  type: 'camera' | 'lidar'
}

export interface AgentBase {
  id: string
  modality: AgentModality
  lifecycle: AgentLifecycle
  position: Vec3
  orientation: Orientation
  speed: number
  sensors: SensorComponent[]
}
