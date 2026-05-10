import type { SensorManifest, SensorOffset, SensorOrientation } from './types'
import type { Vec3 } from '../simulation/types'

export interface AgentPoseInput {
  position: Vec3
  orientation: {
    headingDeg: number
    pitchDeg: number
    rollDeg: number
  }
}

export interface ResolvedSensorPose {
  position: Vec3
  forward: Vec3
  right: Vec3
  up: Vec3
  orientation: SensorOrientation
}

export function resolveSensorPose(
  agent: AgentPoseInput,
  sensor: Pick<SensorManifest, 'offset' | 'orientation'>,
  overrideOrientation?: SensorOrientation
): ResolvedSensorPose {
  const basis = makeBodyBasis(agent.orientation)
  const offset = combineOffset(sensor.offset, basis)
  const sensorPosition = addVec3(agent.position, offset)
  const orientation = overrideOrientation ?? sensor.orientation
  const panBasis = rotateAroundAxis(basis.forward, basis.up, orientation.panDeg)
  const pannedRight = rotateAroundAxis(basis.right, basis.up, orientation.panDeg)
  const lookDirection = rotateAroundAxis(panBasis, pannedRight, -orientation.tiltDeg)
  const projectedUp = normalizeVec3(projectOntoPlane(basis.up, lookDirection), basis.up)

  return {
    position: sensorPosition,
    forward: lookDirection,
    right: pannedRight,
    up: projectedUp,
    orientation,
  }
}

export function makeBodyBasis(orientation: AgentPoseInput['orientation']): {
  forward: Vec3
  right: Vec3
  up: Vec3
} {
  const headingRad = degToRad(orientation.headingDeg)
  const pitchRad = degToRad(orientation.pitchDeg)
  const rollRad = degToRad(orientation.rollDeg)

  const ch = Math.cos(headingRad)
  const sh = Math.sin(headingRad)
  const cp = Math.cos(pitchRad)
  const sp = Math.sin(pitchRad)
  const cr = Math.cos(rollRad)
  const sr = Math.sin(rollRad)

  const forward = normalizeVec3({
    x: sh * cp,
    y: sp,
    z: ch * cp,
  }, { x: 1, y: 0, z: 0 })

  const right = normalizeVec3({
    x: ch * cr + sh * sp * sr,
    y: -cp * sr,
    z: -sh * cr + ch * sp * sr,
  }, { x: 0, y: 0, z: -1 })

  const up = normalizeVec3(crossVec3(forward, right), { x: 0, y: 1, z: 0 })

  return {
    forward,
    right,
    up,
  }
}

function combineOffset(offset: SensorOffset, basis: { forward: Vec3; right: Vec3; up: Vec3 }): Vec3 {
  return {
    x: basis.forward.x * offset.x + basis.right.x * offset.y + basis.up.x * offset.z,
    y: basis.forward.y * offset.x + basis.right.y * offset.y + basis.up.y * offset.z,
    z: basis.forward.z * offset.x + basis.right.z * offset.y + basis.up.z * offset.z,
  }
}

function rotateAroundAxis(vector: Vec3, axis: Vec3, angleDeg: number): Vec3 {
  const angleRad = degToRad(angleDeg)
  const axisUnit = normalizeVec3(axis, axis)
  const cos = Math.cos(angleRad)
  const sin = Math.sin(angleRad)
  const dot = dotVec3(axisUnit, vector)

  return normalizeVec3({
    x:
      vector.x * cos +
      (axisUnit.y * vector.z - axisUnit.z * vector.y) * sin +
      axisUnit.x * dot * (1 - cos),
    y:
      vector.y * cos +
      (axisUnit.z * vector.x - axisUnit.x * vector.z) * sin +
      axisUnit.y * dot * (1 - cos),
    z:
      vector.z * cos +
      (axisUnit.x * vector.y - axisUnit.y * vector.x) * sin +
      axisUnit.z * dot * (1 - cos),
  }, vector)
}

function projectOntoPlane(vector: Vec3, normal: Vec3): Vec3 {
  const scale = dotVec3(vector, normal)
  return {
    x: vector.x - normal.x * scale,
    y: vector.y - normal.y * scale,
    z: vector.z - normal.z * scale,
  }
}

function addVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.x + b.x,
    y: a.y + b.y,
    z: a.z + b.z,
  }
}

function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function normalizeVec3(vector: Vec3, fallback: Vec3): Vec3 {
  const length = Math.hypot(vector.x, vector.y, vector.z)
  if (length < 1e-6) return { ...fallback }
  return {
    x: vector.x / length,
    y: vector.y / length,
    z: vector.z / length,
  }
}

function degToRad(value: number): number {
  return (value * Math.PI) / 180
}
