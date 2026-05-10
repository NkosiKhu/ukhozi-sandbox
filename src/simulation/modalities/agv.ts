import type { SensorManifest } from '../../sensors/types'
import type { WaypointPosition } from '../types'

export interface SimulationAgvState {
  id: string
  modality: 'agv'
  position: WaypointPosition
  forward: WaypointPosition
  orientation: {
    headingDeg: number
    pitchDeg: number
    rollDeg: number
  }
  speed: number
  control: {
    throttle: number
    steering: number
    brake: boolean
  }
  sensors: SensorManifest[]
}

export function createAgvState(input: {
  id: string
  start: WaypointPosition
  headingDeg: number
  sensors: SensorManifest[]
}): SimulationAgvState {
  const forward = forwardFromHeading(input.headingDeg)
  return {
    id: input.id,
    modality: 'agv',
    position: { ...input.start },
    forward,
    orientation: {
      headingDeg: input.headingDeg,
      pitchDeg: 0,
      rollDeg: 0,
    },
    speed: 0,
    control: {
      throttle: 0,
      steering: 0,
      brake: false,
    },
    sensors: input.sensors,
  }
}

export function advanceAgv(
  agent: SimulationAgvState,
  tickMs: number,
  config: {
    agvMaxForwardSpeed: number
    agvMaxReverseSpeed: number
    agvAccelerationRate: number
    agvCoastDecelerationRate: number
    agvBrakeDecelerationRate: number
    agvMaxTurnRateMovingDegPerSec: number
    agvMaxTurnRateStoppedDegPerSec: number
    agvStoppedSpeedEpsilon: number
  },
  ground: {
    sampleCenter(x: number, z: number): {
      y: number
      normal: {
        x: number
        y: number
        z: number
      }
    }
  }
): void {
  const dt = tickMs / 1000
  const targetSpeed = throttleToTargetSpeed(
    agent.control.throttle,
    config.agvMaxForwardSpeed,
    config.agvMaxReverseSpeed
  )

  agent.speed = advanceSpeed(agent.speed, targetSpeed, {
    dt,
    accelerationRate: config.agvAccelerationRate,
    coastDecelerationRate: config.agvCoastDecelerationRate,
    brakeDecelerationRate: config.agvBrakeDecelerationRate,
    brake: agent.control.brake,
  })

  const maxTurnRate = Math.abs(agent.speed) <= config.agvStoppedSpeedEpsilon
    ? config.agvMaxTurnRateStoppedDegPerSec
    : config.agvMaxTurnRateMovingDegPerSec
  agent.orientation.headingDeg += agent.control.steering * maxTurnRate * dt

  const planarForward = forwardFromHeading(agent.orientation.headingDeg)
  const distance = agent.speed * dt
  agent.position.x += planarForward.x * distance
  agent.position.z += planarForward.z * distance

  const groundSample = ground.sampleCenter(agent.position.x, agent.position.z)
  agent.position.y = groundSample.y
  agent.forward = planarForward
  agent.orientation.pitchDeg = 0
  agent.orientation.rollDeg = 0
}

function throttleToTargetSpeed(throttle: number, maxForwardSpeed: number, maxReverseSpeed: number): number {
  if (throttle >= 0) return throttle * maxForwardSpeed
  return throttle * maxReverseSpeed
}

function advanceSpeed(
  current: number,
  target: number,
  config: {
    dt: number
    accelerationRate: number
    coastDecelerationRate: number
    brakeDecelerationRate: number
    brake: boolean
  }
): number {
  if (config.brake) {
    return approach(current, 0, config.brakeDecelerationRate * config.dt)
  }

  if (current !== 0 && target !== 0 && Math.sign(current) !== Math.sign(target)) {
    return approach(current, 0, config.brakeDecelerationRate * config.dt)
  }

  const rate = Math.abs(target) > Math.abs(current)
    ? config.accelerationRate
    : config.coastDecelerationRate
  return approach(current, target, rate * config.dt)
}

function forwardFromHeading(headingDeg: number): WaypointPosition {
  const headingRad = (headingDeg * Math.PI) / 180
  return {
    x: Math.sin(headingRad),
    y: 0,
    z: Math.cos(headingRad),
  }
}

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target)
  if (current > target) return Math.max(current - maxDelta, target)
  return current
}
