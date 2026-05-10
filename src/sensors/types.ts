export interface DroneSnapshot {
  id: string
  timestampMs: number
  imageUrl: string
}

export interface SensorOrientation {
  panDeg: number
  tiltDeg: number
}

export interface SensorOffset {
  x: number
  y: number
  z: number
}

export interface CameraSensorConfig {
  fovDeg: number
  aspect: number
}

export interface LidarSensorConfig {
  hFovDeg: number
  vFovDeg: number
  hDensity: number
  vDensity: number
  maxRangeM: number
  nearPlaneM: number
}

interface SensorManifestBase {
  sensorId: string
  mount: string
  offset: SensorOffset
  orientation: SensorOrientation
  captureIntervalMs: number
}

export interface CameraSensorManifest extends SensorManifestBase {
  type: 'camera'
  config: CameraSensorConfig
}

export interface LidarSensorManifest extends SensorManifestBase {
  type: 'lidar'
  config: LidarSensorConfig
}

export type SensorManifest = CameraSensorManifest | LidarSensorManifest

export interface LidarPoint {
  x: number
  y: number
  z: number
}
