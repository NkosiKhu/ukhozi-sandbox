import type { SensorManifest, SensorOrientation } from '../sensors/types'
import { advanceAgv, createAgvState, type SimulationAgvState } from './modalities/agv'
import { advanceFixedWing, createFixedWingState, type SimulationFixedWingState } from './modalities/fixedWing'
import { advanceQuadcopter, createQuadcopterState, type SimulationQuadcopterState } from './modalities/quadcopter'
import type { WaypointPosition } from './types'

export type SimulationAgentState = SimulationQuadcopterState | SimulationFixedWingState | SimulationAgvState

export interface SimulationAgentSnapshot {
  id: string
  modality: 'quadcopter' | 'fixed_wing' | 'agv'
  position: WaypointPosition
  forward: WaypointPosition
  orientation: {
    headingDeg: number
    pitchDeg: number
    rollDeg: number
  }
  speed: number
}

export interface SensorRuntimeState {
  manifest: SensorManifest
  orientation: SensorOrientation
  nextCaptureAtMs: number
}

export interface SimulationCaptureRequest {
  agentId: string
  sensor: SensorManifest
  orientation: SensorOrientation
  worldTimeMs: number
}

export interface WorldSpawnCommand {
  type: 'spawn_agent'
  agentId?: string
  modality: 'quadcopter' | 'fixed_wing' | 'agv'
  start: WaypointPosition
  speed?: number
  headingDeg?: number
  pitchDeg?: number
  rollDeg?: number
  waypoints?: WaypointPosition[]
  sensors: SensorManifest[]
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

export interface WorldSetAgvControlsCommand {
  type: 'set_agv_controls'
  agentId: string
  throttle?: number
  steering?: number
  brake?: boolean
}

export type WorldCommand =
  | WorldSpawnCommand
  | WorldSetWaypointsCommand
  | WorldSetSensorOrientationCommand
  | WorldSetFixedWingControlsCommand
  | WorldSetAgvControlsCommand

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
    agvMaxForwardSpeed: number
    agvMaxReverseSpeed: number
    agvAccelerationRate: number
    agvCoastDecelerationRate: number
    agvBrakeDecelerationRate: number
    agvMaxTurnRateMovingDegPerSec: number
    agvMaxTurnRateStoppedDegPerSec: number
    agvStoppedSpeedEpsilon: number
  }
}

export interface SimulationTickResult {
  worldTimeMs: number
  agents: SimulationAgentSnapshot[]
  captureRequests: SimulationCaptureRequest[]
}

export interface SimulationWorld {
  getSnapshot(): SimulationTickResult
  tick(): SimulationTickResult
  applyCommand(command: WorldCommand): Array<
    | {
        type: 'agent_spawned'
        worldTimeMs: number
        agentId: string
        modality: 'quadcopter' | 'fixed_wing' | 'agv'
        sensors: SensorManifest[]
      }
    | {
        type: 'error'
        message: string
      }
  >
}

interface AgentRuntime {
  state: SimulationAgentState
  sensorsById: Map<string, SensorRuntimeState>
  waypoints: WaypointPosition[]
}

export function createSimulationWorld(config: SimulationWorldConfig): SimulationWorld {
  const agentsById = new Map<string, AgentRuntime>()
  const world = {
    tickMs: config.tickMs,
    worldTimeMs: config.worldTimeMs,
  }

  const snapshot = (captureRequests: SimulationCaptureRequest[] = []): SimulationTickResult => ({
    worldTimeMs: world.worldTimeMs,
    agents: [...agentsById.values()].map(({ state }) => ({
      id: state.id,
      modality: state.modality,
      position: { ...state.position },
      forward: { ...state.forward },
      orientation: { ...state.orientation },
      speed: state.speed,
    })),
    captureRequests,
  })

  return {
    getSnapshot() {
      return snapshot()
    },
    tick() {
      for (const runtime of agentsById.values()) {
        if (runtime.state.modality === 'quadcopter') {
          advanceQuadcopter(runtime.state, runtime, world.tickMs)
        } else if (runtime.state.modality === 'fixed_wing') {
          advanceFixedWing(runtime.state, world.tickMs, {
            fixedWingRudderTurnRateDegPerSec: config.defaults.fixedWingRudderTurnRateDegPerSec,
            fixedWingAileronRollRateDegPerSec: config.defaults.fixedWingAileronRollRateDegPerSec,
            fixedWingElevatorPitchRateDegPerSec: config.defaults.fixedWingElevatorPitchRateDegPerSec,
            fixedWingBankTurnRateDegPerSec: config.defaults.fixedWingBankTurnRateDegPerSec,
            fixedWingThrottleAccelPerSec: config.defaults.fixedWingThrottleAccelPerSec,
            fixedWingMinSpeed: config.defaults.fixedWingMinSpeed,
            fixedWingMaxSpeed: config.defaults.fixedWingMaxSpeed,
          })
        } else {
          advanceAgv(runtime.state, world.tickMs, {
            agvMaxForwardSpeed: config.defaults.agvMaxForwardSpeed,
            agvMaxReverseSpeed: config.defaults.agvMaxReverseSpeed,
            agvAccelerationRate: config.defaults.agvAccelerationRate,
            agvCoastDecelerationRate: config.defaults.agvCoastDecelerationRate,
            agvBrakeDecelerationRate: config.defaults.agvBrakeDecelerationRate,
            agvMaxTurnRateMovingDegPerSec: config.defaults.agvMaxTurnRateMovingDegPerSec,
            agvMaxTurnRateStoppedDegPerSec: config.defaults.agvMaxTurnRateStoppedDegPerSec,
            agvStoppedSpeedEpsilon: config.defaults.agvStoppedSpeedEpsilon,
          }, {
            sampleCenter: (_x, _z) => ({
              y: 0,
              normal: { x: 0, y: 1, z: 0 },
            }),
          })
        }
      }

      world.worldTimeMs += world.tickMs

      const captureRequests: SimulationCaptureRequest[] = []
      for (const runtime of agentsById.values()) {
        for (const sensor of runtime.sensorsById.values()) {
          while (world.worldTimeMs >= sensor.nextCaptureAtMs) {
            captureRequests.push({
              agentId: runtime.state.id,
              sensor: sensor.manifest,
              orientation: { ...sensor.orientation },
              worldTimeMs: sensor.nextCaptureAtMs,
            })
            sensor.nextCaptureAtMs += sensor.manifest.captureIntervalMs
          }
        }
      }

      return snapshot(captureRequests)
    },
    applyCommand(command) {
      switch (command.type) {
        case 'spawn_agent': {
          const validationError = validateSensorManifest(command.modality, command.sensors)
          if (validationError) return [{ type: 'error', message: validationError }]

          const agentId = command.agentId
            ?? (
              command.modality === 'quadcopter'
                ? `quadcopter-${agentsById.size + 1}`
                : command.modality === 'fixed_wing'
                  ? `fixed-wing-${agentsById.size + 1}`
                  : `agv-${agentsById.size + 1}`
            )
          const sensors = command.sensors.map(cloneSensorManifest)
          const runtime: AgentRuntime = {
            state: command.modality === 'quadcopter'
              ? createQuadcopterState({
                  id: agentId,
                  start: command.start,
                  speed: command.speed ?? config.defaults.quadcopterSpeed,
                  waypointsProvided: Boolean(command.waypoints?.length),
                  sensors,
                })
              : command.modality === 'fixed_wing'
                ? createFixedWingState({
                    id: agentId,
                    start: command.start,
                    speed: command.speed ?? config.defaults.fixedWingSpeed,
                    headingDeg: command.headingDeg ?? 0,
                    pitchDeg: command.pitchDeg ?? 0,
                    rollDeg: command.rollDeg ?? 0,
                    sensors,
                  })
                : createAgvState({
                    id: agentId,
                    start: command.start,
                    headingDeg: command.headingDeg ?? 0,
                    sensors,
                  }),
            sensorsById: new Map(
              sensors.map((sensor) => [
                sensor.sensorId,
                {
                  manifest: sensor,
                  orientation: { ...sensor.orientation },
                  nextCaptureAtMs: world.worldTimeMs + sensor.captureIntervalMs,
                } satisfies SensorRuntimeState,
              ])
            ),
            waypoints: command.waypoints?.map((waypoint) => ({ ...waypoint })) ?? [],
          }
          agentsById.set(agentId, runtime)

          return [{
            type: 'agent_spawned',
            worldTimeMs: world.worldTimeMs,
            agentId,
            modality: runtime.state.modality,
            sensors: sensors.map(cloneSensorManifest),
          }]
        }
        case 'set_waypoints': {
          const runtime = agentsById.get(command.agentId)
          if (!runtime) {
            return [{ type: 'error', message: `Agent not found: ${command.agentId}` }]
          }
          if (runtime.state.modality !== 'quadcopter') {
            return [{ type: 'error', message: `Waypoints not supported for modality: ${runtime.state.modality}` }]
          }
          runtime.waypoints = command.waypoints.map((waypoint) => ({ ...waypoint }))
          runtime.state.waypointIndex = 0
          runtime.state.waypointSource = 'client_provided'
          return []
        }
        case 'set_sensor_orientation': {
          const runtime = agentsById.get(command.agentId)
          const sensor = runtime?.sensorsById.get(command.sensorId)
          if (!runtime || !sensor) {
            return [{ type: 'error', message: `Sensor not found: ${command.sensorId}` }]
          }
          sensor.orientation.panDeg = command.panDeg
          sensor.orientation.tiltDeg = command.tiltDeg
          return []
        }
        case 'set_fixed_wing_controls': {
          const runtime = agentsById.get(command.agentId)
          if (!runtime) {
            return [{ type: 'error', message: `Agent not found: ${command.agentId}` }]
          }
          if (runtime.state.modality !== 'fixed_wing') {
            return [{ type: 'error', message: `Fixed-wing controls not supported for modality: ${runtime.state.modality}` }]
          }
          if (command.aileron != null) runtime.state.control.aileron = clamp(command.aileron, -1, 1)
          if (command.elevator != null) runtime.state.control.elevator = clamp(command.elevator, -1, 1)
          if (command.rudder != null) runtime.state.control.rudder = clamp(command.rudder, -1, 1)
          if (command.throttle != null) runtime.state.control.throttle = clamp(command.throttle, -1, 1)
          return []
        }
        case 'set_agv_controls': {
          const runtime = agentsById.get(command.agentId)
          if (!runtime) {
            return [{ type: 'error', message: `Agent not found: ${command.agentId}` }]
          }
          if (runtime.state.modality !== 'agv') {
            return [{ type: 'error', message: `AGV controls not supported for modality: ${runtime.state.modality}` }]
          }
          if (command.throttle != null) runtime.state.control.throttle = clamp(command.throttle, -1, 1)
          if (command.steering != null) runtime.state.control.steering = clamp(command.steering, -1, 1)
          if (command.brake != null) runtime.state.control.brake = command.brake
          return []
        }
      }
    },
  }
}

function validateSensorManifest(
  modality: 'quadcopter' | 'fixed_wing' | 'agv',
  sensors: SensorManifest[]
): string | null {
  const seen = new Set<string>()
  let cameraCount = 0
  let lidarCount = 0

  for (const sensor of sensors) {
    if (seen.has(sensor.sensorId)) {
      return `Duplicate sensorId: ${sensor.sensorId}`
    }
    seen.add(sensor.sensorId)

    if (sensor.captureIntervalMs <= 0) {
      return `Invalid capture interval for sensor: ${sensor.sensorId}`
    }
    if (sensor.type === 'camera') cameraCount += 1
    if (sensor.type === 'lidar') lidarCount += 1
  }

  if (modality === 'fixed_wing' && cameraCount > 1) {
    return 'Fixed-wing agents support at most one camera sensor'
  }
  if (modality === 'fixed_wing' && lidarCount > 1) {
    return 'Fixed-wing agents support at most one lidar sensor'
  }

  return null
}

function cloneSensorManifest(sensor: SensorManifest): SensorManifest {
  if (sensor.type === 'camera') {
    return {
      ...sensor,
      offset: { ...sensor.offset },
      orientation: { ...sensor.orientation },
      config: { ...sensor.config },
    }
  }
  return {
    ...sensor,
    offset: { ...sensor.offset },
    orientation: { ...sensor.orientation },
    config: { ...sensor.config },
  }
}

function clamp(value: number, minValue: number, maxValue: number): number {
  return Math.max(minValue, Math.min(maxValue, value))
}
