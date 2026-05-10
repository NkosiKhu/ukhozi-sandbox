import type { SensorManifest } from '../../sensors/types'
import type { WaypointPosition } from '../types'

export interface SimulationFixedWingState {
  id: string
  modality: 'fixed_wing'
  position: WaypointPosition
  forward: WaypointPosition
  orientation: {
    headingDeg: number
    pitchDeg: number
    rollDeg: number
  }
  speed: number
  control: {
    aileron: number
    elevator: number
    rudder: number
    throttle: number
  }
  sensors: SensorManifest[]
}

export function createFixedWingState(input: {
  id: string
  start: WaypointPosition
  speed: number
  headingDeg: number
  pitchDeg: number
  rollDeg: number
  sensors: SensorManifest[]
}): SimulationFixedWingState {
  const forward = forwardFromOrientation(input.headingDeg, input.pitchDeg)
  return {
    id: input.id,
    modality: 'fixed_wing',
    position: { ...input.start },
    forward,
    orientation: {
      headingDeg: input.headingDeg,
      pitchDeg: input.pitchDeg,
      rollDeg: input.rollDeg,
    },
    speed: input.speed,
    control: {
      aileron: 0,
      elevator: 0,
      rudder: 0,
      throttle: 0,
    },
    sensors: input.sensors,
  }
}

export function advanceFixedWing(
  agent: SimulationFixedWingState,
  tickMs: number,
  config: {
    fixedWingRudderTurnRateDegPerSec: number
    fixedWingAileronRollRateDegPerSec: number
    fixedWingElevatorPitchRateDegPerSec: number
    fixedWingBankTurnRateDegPerSec: number
    fixedWingThrottleAccelPerSec: number
    fixedWingMinSpeed: number
    fixedWingMaxSpeed: number
  }
): void {
  const dt = tickMs / 1000
  agent.orientation.rollDeg += agent.control.aileron * config.fixedWingAileronRollRateDegPerSec * dt
  agent.orientation.pitchDeg += agent.control.elevator * config.fixedWingElevatorPitchRateDegPerSec * dt
  agent.orientation.headingDeg += agent.control.rudder * config.fixedWingRudderTurnRateDegPerSec * dt
  agent.orientation.headingDeg += (agent.orientation.rollDeg / 45) * config.fixedWingBankTurnRateDegPerSec * dt
  agent.speed += agent.control.throttle * config.fixedWingThrottleAccelPerSec * dt
  agent.speed = clamp(agent.speed, config.fixedWingMinSpeed, config.fixedWingMaxSpeed)
  agent.orientation.rollDeg = clamp(agent.orientation.rollDeg, -60, 60)
  agent.orientation.pitchDeg = clamp(agent.orientation.pitchDeg, -30, 30)

  agent.forward = forwardFromOrientation(agent.orientation.headingDeg, agent.orientation.pitchDeg)
  const distance = agent.speed * dt
  agent.position.x += agent.forward.x * distance
  agent.position.y += agent.forward.y * distance
  agent.position.z += agent.forward.z * distance
}

function forwardFromOrientation(headingDeg: number, pitchDeg: number): WaypointPosition {
  const headingRad = (headingDeg * Math.PI) / 180
  const pitchRad = (pitchDeg * Math.PI) / 180
  const cosPitch = Math.cos(pitchRad)
  return {
    x: Math.sin(headingRad) * cosPitch,
    y: Math.sin(pitchRad),
    z: Math.cos(headingRad) * cosPitch,
  }
}

function clamp(value: number, minValue: number, maxValue: number): number {
  return Math.max(minValue, Math.min(maxValue, value))
}
