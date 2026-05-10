import type { SensorComponent } from '../simulation/types'

export interface DroneSnapshot {
  id: string
  timestampMs: number
  imageUrl: string
}

export interface CameraOrientation {
  panDeg: number
  tiltDeg: number
}

export interface CameraSensorConfig {
  fovDeg: number
  aspect: number
  captureIntervalSec: number
  orientation: CameraOrientation
  mount?: {
    offset: {
      x: number
      y: number
      z: number
    }
  }
}

export interface CameraSensor extends SensorComponent {
  type: 'camera'
  config: CameraSensorConfig
}
