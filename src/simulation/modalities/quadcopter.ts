import type { SensorManifest } from '../../sensors/types'
import type { WaypointPosition } from '../types'

export interface SimulationQuadcopterState {
  id: string
  modality: 'quadcopter'
  position: WaypointPosition
  forward: WaypointPosition
  orientation: {
    headingDeg: number
    pitchDeg: number
    rollDeg: number
  }
  speed: number
  waypointIndex: number
  waypointSource: 'client_provided' | 'mock_sweep_from_building_bounds'
  sensors: SensorManifest[]
}

export function createQuadcopterState(input: {
  id: string
  start: WaypointPosition
  speed: number
  waypointsProvided: boolean
  sensors: SensorManifest[]
}): SimulationQuadcopterState {
  return {
    id: input.id,
    modality: 'quadcopter',
    position: { ...input.start },
    forward: { x: 1, y: 0, z: 0 },
    orientation: {
      headingDeg: 90,
      pitchDeg: 0,
      rollDeg: 0,
    },
    speed: input.speed,
    waypointIndex: 0,
    waypointSource: input.waypointsProvided ? 'client_provided' : 'mock_sweep_from_building_bounds',
    sensors: input.sensors,
  }
}

export function advanceQuadcopter(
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
    agent.orientation.headingDeg = (Math.atan2(agent.forward.x, agent.forward.z) * 180) / Math.PI
    agent.orientation.pitchDeg = (Math.asin(agent.forward.y) * 180) / Math.PI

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
