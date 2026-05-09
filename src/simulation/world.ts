import type { WaypointPosition } from './types'

export interface SimulationAgentState {
  id: string
  modality: 'quadcopter'
  position: WaypointPosition
  forward: WaypointPosition
  speed: number
  waypointIndex: number
  waypointSource: 'client_provided' | 'mock_sweep_from_building_bounds'
}

export interface SimulationSensorSchedule {
  sensorId: string
  type: 'camera'
  captureIntervalMs: number
  nextCaptureAtMs: number
}

export interface SimulationWorldConfig {
  tickMs: number
  worldTimeMs: number
  quadcopter: {
    id: string
    start: WaypointPosition
    speed: number
    waypoints: WaypointPosition[]
    waypointSource: 'client_provided' | 'mock_sweep_from_building_bounds'
  }
  cameraSensor: {
    id: string
    captureIntervalMs: number
  }
}

export interface SimulationTickResult {
  worldTimeMs: number
  agent: SimulationAgentState
  captureRequests: Array<{
    agentId: string
    sensorId: string
    worldTimeMs: number
    pose: {
      position: WaypointPosition
      forward: WaypointPosition
    }
  }>
}

export interface SimulationWorld {
  getSnapshot(): SimulationTickResult
  tick(): SimulationTickResult
}

export function createSimulationWorld(config: SimulationWorldConfig): SimulationWorld {
  const agent: SimulationAgentState = {
    id: config.quadcopter.id,
    modality: 'quadcopter',
    position: { ...config.quadcopter.start },
    forward: { x: 1, y: 0, z: 0 },
    speed: config.quadcopter.speed,
    waypointIndex: 0,
    waypointSource: config.quadcopter.waypointSource,
  }

  const sensor: SimulationSensorSchedule = {
    sensorId: config.cameraSensor.id,
    type: 'camera',
    captureIntervalMs: config.cameraSensor.captureIntervalMs,
    nextCaptureAtMs: config.worldTimeMs + config.cameraSensor.captureIntervalMs,
  }

  const world = {
    tickMs: config.tickMs,
    worldTimeMs: config.worldTimeMs,
    waypoints: config.quadcopter.waypoints.map((waypoint) => ({ ...waypoint })),
  }

  const snapshot = (captureRequests: SimulationTickResult['captureRequests'] = []): SimulationTickResult => ({
    worldTimeMs: world.worldTimeMs,
    agent: {
      ...agent,
      position: { ...agent.position },
      forward: { ...agent.forward },
    },
    captureRequests,
  })

  return {
    getSnapshot() {
      return snapshot()
    },
    tick() {
      advanceQuadcopter(agent, world.waypoints, world.tickMs)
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
          },
        })
        sensor.nextCaptureAtMs += sensor.captureIntervalMs
      }

      return snapshot(captureRequests)
    },
  }
}

function advanceQuadcopter(agent: SimulationAgentState, waypoints: WaypointPosition[], tickMs: number): void {
  if (waypoints.length === 0) return

  let remaining = agent.speed * (tickMs / 1000)
  while (remaining > 0) {
    const target = waypoints[agent.waypointIndex]
    const dx = target.x - agent.position.x
    const dy = target.y - agent.position.y
    const dz = target.z - agent.position.z
    const distance = Math.hypot(dx, dy, dz)
    if (distance < 1e-4) {
      agent.waypointIndex = (agent.waypointIndex + 1) % waypoints.length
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
      agent.waypointIndex = (agent.waypointIndex + 1) % waypoints.length
    }
  }
}
