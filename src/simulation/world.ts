import type { WaypointPosition } from './types'

interface CameraOrientationState {
  panDeg: number
  tiltDeg: number
}

interface SimulationAgentCommonState {
  id: string
  modality: 'quadcopter' | 'fixed_wing'
  position: WaypointPosition
  forward: WaypointPosition
  speed: number
  cameraOrientation: {
    panDeg: number
    tiltDeg: number
  }
}

export interface SimulationQuadcopterState extends SimulationAgentCommonState {
  modality: 'quadcopter'
  waypointIndex: number
  waypointSource: 'client_provided' | 'mock_sweep_from_building_bounds'
}

export interface SimulationFixedWingState extends SimulationAgentCommonState {
  modality: 'fixed_wing'
  headingDeg: number
  pitchDeg: number
  rollDeg: number
  control: {
    aileron: number
    elevator: number
    rudder: number
    throttle: number
  }
}

export type SimulationAgentState = SimulationQuadcopterState | SimulationFixedWingState

export interface SimulationSensorSchedule {
  sensorId: string
  type: 'camera'
  captureIntervalMs: number
  nextCaptureAtMs: number
}

export interface WorldSpawnCommand {
  type: 'spawn_agent'
  agentId?: string
  modality: 'quadcopter' | 'fixed_wing'
  start: WaypointPosition
  speed?: number
  headingDeg?: number
  pitchDeg?: number
  rollDeg?: number
  waypoints?: WaypointPosition[]
  sensorConfig?: {
    camera?: {
      panDeg?: number
      tiltDeg?: number
      captureIntervalMs?: number
    }
  }
}

export interface WorldSetWaypointsCommand {
  type: 'set_waypoints'
  agentId: string
  waypoints: WaypointPosition[]
}

export interface WorldSetSensorOrientationCommand {
  type: 'set_sensor_orientation'
  agentId: string
  sensorId: string
  panDeg: number
  tiltDeg: number
}

export interface WorldSetFixedWingControlsCommand {
  type: 'set_fixed_wing_controls'
  agentId: string
  aileron?: number
  elevator?: number
  rudder?: number
  throttle?: number
}

export type WorldCommand =
  | WorldSpawnCommand
  | WorldSetWaypointsCommand
  | WorldSetSensorOrientationCommand
  | WorldSetFixedWingControlsCommand

export interface SimulationWorldConfig {
  tickMs: number
  worldTimeMs: number
  defaults: {
    quadcopterSpeed: number
    fixedWingSpeed: number
    fixedWingMinSpeed: number
    fixedWingMaxSpeed: number
    fixedWingRudderTurnRateDegPerSec: number
    fixedWingAileronRollRateDegPerSec: number
    fixedWingElevatorPitchRateDegPerSec: number
    fixedWingBankTurnRateDegPerSec: number
    fixedWingThrottleAccelPerSec: number
    cameraSensorId: string
    cameraCaptureIntervalMs: number
    cameraOrientation: CameraOrientationState
  }
}

export interface SimulationTickResult {
  worldTimeMs: number
  agent: SimulationAgentState | null
      captureRequests: Array<{
        agentId: string
        sensorId: string
        worldTimeMs: number
        pose: {
      position: WaypointPosition
      forward: WaypointPosition
      cameraOrientation: {
        panDeg: number
        tiltDeg: number
      }
    }
  }>
}

export interface SimulationWorld {
  getSnapshot(): SimulationTickResult
  tick(): SimulationTickResult
  applyCommand(command: WorldCommand): Array<
    | {
        type: 'agent_spawned'
        worldTimeMs: number
        agentId: string
        modality: 'quadcopter' | 'fixed_wing'
      }
    | {
        type: 'error'
        message: string
      }
  >
}

export function createSimulationWorld(config: SimulationWorldConfig): SimulationWorld {
  let agent: SimulationAgentState | null = null
  let sensor: SimulationSensorSchedule | null = null
  const world = {
    tickMs: config.tickMs,
    worldTimeMs: config.worldTimeMs,
    waypoints: [] as WaypointPosition[],
  }

  const snapshot = (captureRequests: SimulationTickResult['captureRequests'] = []): SimulationTickResult => ({
    worldTimeMs: world.worldTimeMs,
    agent: agent ? {
      ...agent,
      position: { ...agent.position },
      forward: { ...agent.forward },
      cameraOrientation: { ...agent.cameraOrientation },
    } : null,
    captureRequests,
  })

  return {
    getSnapshot() {
      return snapshot()
    },
    tick() {
      if (!agent || !sensor) {
        world.worldTimeMs += world.tickMs
        return snapshot()
      }

      if (agent.modality === 'quadcopter') {
        advanceQuadcopter(agent, world, world.tickMs)
      } else {
        advanceFixedWing(agent, world.tickMs, {
          fixedWingRudderTurnRateDegPerSec: config.defaults.fixedWingRudderTurnRateDegPerSec,
          fixedWingAileronRollRateDegPerSec: config.defaults.fixedWingAileronRollRateDegPerSec,
          fixedWingElevatorPitchRateDegPerSec: config.defaults.fixedWingElevatorPitchRateDegPerSec,
          fixedWingBankTurnRateDegPerSec: config.defaults.fixedWingBankTurnRateDegPerSec,
          fixedWingThrottleAccelPerSec: config.defaults.fixedWingThrottleAccelPerSec,
          fixedWingMinSpeed: config.defaults.fixedWingMinSpeed,
          fixedWingMaxSpeed: config.defaults.fixedWingMaxSpeed,
        })
      }
      world.worldTimeMs += world.tickMs

      const captureRequests: SimulationTickResult['captureRequests'] = []
      while (world.worldTimeMs >= sensor.nextCaptureAtMs) {
        captureRequests.push({
          agentId: agent.id,
          sensorId: sensor.sensorId,
          worldTimeMs: sensor.nextCaptureAtMs,
          pose: {
            position: { ...agent.position },
            forward: { ...agent.forward },
            cameraOrientation: { ...agent.cameraOrientation },
          },
        })
        sensor.nextCaptureAtMs += sensor.captureIntervalMs
      }

      return snapshot(captureRequests)
    },
    applyCommand(command) {
      switch (command.type) {
        case 'spawn_agent': {
          const sensorConfig = command.sensorConfig?.camera
          if (command.modality === 'quadcopter') {
            const speed = command.speed ?? config.defaults.quadcopterSpeed
            const waypoints = command.waypoints?.map((waypoint) => ({ ...waypoint })) ?? []
            agent = {
              id: command.agentId ?? 'quadcopter-1',
              modality: 'quadcopter',
              position: { ...command.start },
              forward: { x: 1, y: 0, z: 0 },
              speed,
              waypointIndex: 0,
              waypointSource: command.waypoints ? 'client_provided' : 'mock_sweep_from_building_bounds',
              cameraOrientation: {
                panDeg: sensorConfig?.panDeg ?? config.defaults.cameraOrientation.panDeg,
                tiltDeg: sensorConfig?.tiltDeg ?? config.defaults.cameraOrientation.tiltDeg,
              },
            }
            world.waypoints = waypoints
          } else {
            const speed = command.speed ?? config.defaults.fixedWingSpeed
            const headingDeg = command.headingDeg ?? 0
            const pitchDeg = command.pitchDeg ?? 0
            const rollDeg = command.rollDeg ?? 0
            const headingRad = (headingDeg * Math.PI) / 180
            const pitchRad = (pitchDeg * Math.PI) / 180
            const cosPitch = Math.cos(pitchRad)
            agent = {
              id: command.agentId ?? 'fixed-wing-1',
              modality: 'fixed_wing',
              position: { ...command.start },
              forward: {
                x: Math.sin(headingRad) * cosPitch,
                y: Math.sin(pitchRad),
                z: Math.cos(headingRad) * cosPitch,
              },
              speed,
              headingDeg,
              pitchDeg,
              rollDeg,
              control: {
                aileron: 0,
                elevator: 0,
                rudder: 0,
                throttle: 0,
              },
              cameraOrientation: {
                panDeg: sensorConfig?.panDeg ?? config.defaults.cameraOrientation.panDeg,
                tiltDeg: sensorConfig?.tiltDeg ?? config.defaults.cameraOrientation.tiltDeg,
              },
            }
            world.waypoints = []
          }
          sensor = {
            sensorId: config.defaults.cameraSensorId,
            type: 'camera',
            captureIntervalMs: sensorConfig?.captureIntervalMs ?? config.defaults.cameraCaptureIntervalMs,
            nextCaptureAtMs: world.worldTimeMs + (sensorConfig?.captureIntervalMs ?? config.defaults.cameraCaptureIntervalMs),
          }
          return [{
            type: 'agent_spawned',
            worldTimeMs: world.worldTimeMs,
            agentId: agent.id,
            modality: agent.modality,
          }]
        }
        case 'set_waypoints': {
          if (!agent || agent.id !== command.agentId) {
            return [{ type: 'error', message: `Agent not found: ${command.agentId}` }]
          }
          if (agent.modality !== 'quadcopter') {
            return [{ type: 'error', message: `Waypoints not supported for modality: ${agent.modality}` }]
          }
          world.waypoints = command.waypoints.map((waypoint) => ({ ...waypoint }))
          agent.waypointIndex = 0
          agent.waypointSource = 'client_provided'
          return []
        }
        case 'set_sensor_orientation': {
          if (!agent || agent.id !== command.agentId || !sensor || sensor.sensorId !== command.sensorId) {
            return [{ type: 'error', message: `Sensor not found: ${command.sensorId}` }]
          }
          agent.cameraOrientation.panDeg = command.panDeg
          agent.cameraOrientation.tiltDeg = command.tiltDeg
          return []
        }
        case 'set_fixed_wing_controls': {
          if (!agent || agent.id !== command.agentId) {
            return [{ type: 'error', message: `Agent not found: ${command.agentId}` }]
          }
          if (agent.modality !== 'fixed_wing') {
            return [{ type: 'error', message: `Fixed-wing controls not supported for modality: ${agent.modality}` }]
          }
          if (command.aileron != null) agent.control.aileron = clamp(command.aileron, -1, 1)
          if (command.elevator != null) agent.control.elevator = clamp(command.elevator, -1, 1)
          if (command.rudder != null) agent.control.rudder = clamp(command.rudder, -1, 1)
          if (command.throttle != null) agent.control.throttle = clamp(command.throttle, -1, 1)
          return []
        }
      }
    },
  }
}

function advanceQuadcopter(
  agent: SimulationQuadcopterState,
  world: { waypoints: WaypointPosition[] },
  tickMs: number
): void {
  if (world.waypoints.length === 0) return

  let remaining = agent.speed * (tickMs / 1000)
  while (remaining > 0 && world.waypoints.length > 0) {
    const target = world.waypoints[agent.waypointIndex]
    const dx = target.x - agent.position.x
    const dy = target.y - agent.position.y
    const dz = target.z - agent.position.z
    const distance = Math.hypot(dx, dy, dz)
    if (distance < 1e-4) {
      if (agent.waypointIndex >= world.waypoints.length - 1) {
        world.waypoints = []
        agent.waypointIndex = 0
        return
      }
      agent.waypointIndex += 1
      continue
    }

    agent.forward.x = dx / distance
    agent.forward.y = dy / distance
    agent.forward.z = dz / distance

    const travel = Math.min(distance, remaining)
    agent.position.x += agent.forward.x * travel
    agent.position.y += agent.forward.y * travel
    agent.position.z += agent.forward.z * travel
    remaining -= travel

    if (travel >= distance - 1e-4) {
      if (agent.waypointIndex >= world.waypoints.length - 1) {
        agent.position = { ...target }
        world.waypoints = []
        agent.waypointIndex = 0
        return
      }
      agent.waypointIndex += 1
    }
  }
}

function advanceFixedWing(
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
  agent.rollDeg += agent.control.aileron * config.fixedWingAileronRollRateDegPerSec * dt
  agent.pitchDeg += agent.control.elevator * config.fixedWingElevatorPitchRateDegPerSec * dt
  agent.headingDeg += agent.control.rudder * config.fixedWingRudderTurnRateDegPerSec * dt
  agent.headingDeg += (agent.rollDeg / 45) * config.fixedWingBankTurnRateDegPerSec * dt
  agent.speed += agent.control.throttle * config.fixedWingThrottleAccelPerSec * dt
  agent.speed = clamp(agent.speed, config.fixedWingMinSpeed, config.fixedWingMaxSpeed)
  agent.rollDeg = clamp(agent.rollDeg, -60, 60)
  agent.pitchDeg = clamp(agent.pitchDeg, -30, 30)
  const headingRad = (agent.headingDeg * Math.PI) / 180
  const pitchRad = (agent.pitchDeg * Math.PI) / 180
  const cosPitch = Math.cos(pitchRad)

  agent.forward.x = Math.sin(headingRad) * cosPitch
  agent.forward.y = Math.sin(pitchRad)
  agent.forward.z = Math.cos(headingRad) * cosPitch

  const distance = agent.speed * dt
  agent.position.x += agent.forward.x * distance
  agent.position.y += agent.forward.y * distance
  agent.position.z += agent.forward.z * distance
}

function clamp(value: number, minValue: number, maxValue: number): number {
  return Math.max(minValue, Math.min(maxValue, value))
}
