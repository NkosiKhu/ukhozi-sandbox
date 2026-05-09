import type { WaypointPosition } from './types'

export interface SimulationAgentState {
  id: string
  modality: 'quadcopter'
  position: WaypointPosition
  forward: WaypointPosition
  speed: number
  waypointIndex: number
  waypointSource: 'client_provided' | 'mock_sweep_from_building_bounds'
  cameraOrientation: {
    panDeg: number
    tiltDeg: number
  }
}

export interface SimulationSensorSchedule {
  sensorId: string
  type: 'camera'
  captureIntervalMs: number
  nextCaptureAtMs: number
}

export interface WorldSpawnCommand {
  type: 'spawn_agent'
  agentId?: string
  modality: 'quadcopter'
  start: WaypointPosition
  speed?: number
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

export type WorldCommand =
  | WorldSpawnCommand
  | WorldSetWaypointsCommand
  | WorldSetSensorOrientationCommand

export interface SimulationWorldConfig {
  tickMs: number
  worldTimeMs: number
  defaults: {
    quadcopterSpeed: number
    cameraSensorId: string
    cameraCaptureIntervalMs: number
    cameraOrientation: {
      panDeg: number
      tiltDeg: number
    }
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
        modality: 'quadcopter'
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

      advanceQuadcopter(agent, world, world.tickMs)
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
          const speed = command.speed ?? config.defaults.quadcopterSpeed
          const waypoints = command.waypoints?.map((waypoint) => ({ ...waypoint })) ?? []
          const sensorConfig = command.sensorConfig?.camera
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
          sensor = {
            sensorId: config.defaults.cameraSensorId,
            type: 'camera',
            captureIntervalMs: sensorConfig?.captureIntervalMs ?? config.defaults.cameraCaptureIntervalMs,
            nextCaptureAtMs: world.worldTimeMs + (sensorConfig?.captureIntervalMs ?? config.defaults.cameraCaptureIntervalMs),
          }
          world.waypoints = waypoints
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
      }
    },
  }
}

function advanceQuadcopter(
  agent: SimulationAgentState,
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
