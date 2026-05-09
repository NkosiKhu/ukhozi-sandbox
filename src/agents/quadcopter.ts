import * as THREE from 'three'
import type { AgentBase, WaypointPosition } from '../simulation/types'
import type { CameraSensor } from '../sensors/types'

export interface QuadcopterAgent extends AgentBase {
  modality: 'quadcopter'
  waypointSource: 'client_provided' | 'mock_sweep_from_building_bounds'
  waypoints: WaypointPosition[]
  waypointIndex: number
  cameraSensor: CameraSensor
  forward: THREE.Vector3
  update(deltaSec: number): void
}

export interface CreateQuadcopterAgentOptions {
  id: string
  start: WaypointPosition
  speed: number
  waypoints: WaypointPosition[]
  waypointSource: 'client_provided' | 'mock_sweep_from_building_bounds'
  cameraSensor: CameraSensor
}

export function createQuadcopterAgent({
  id,
  start,
  speed,
  waypoints,
  waypointSource,
  cameraSensor,
}: CreateQuadcopterAgentOptions): QuadcopterAgent {
  const forward = new THREE.Vector3(1, 0, 0)

  return {
    id,
    modality: 'quadcopter',
    lifecycle: 'active',
    position: { ...start },
    orientation: { yaw: 0, pitch: 0, roll: 0 },
    speed,
    sensors: [cameraSensor],
    waypointSource,
    waypoints,
    waypointIndex: 0,
    cameraSensor,
    forward,
    update(deltaSec: number) {
      if (this.waypoints.length === 0) return

      let remaining = this.speed * deltaSec
      while (remaining > 0) {
        const target = this.waypoints[this.waypointIndex]
        const toTarget = new THREE.Vector3(
          target.x - this.position.x,
          target.y - this.position.y,
          target.z - this.position.z
        )
        const distance = toTarget.length()
        if (distance < 1e-4) {
          this.waypointIndex = (this.waypointIndex + 1) % this.waypoints.length
          continue
        }

        this.forward.copy(toTarget).normalize()
        const travel = Math.min(distance, remaining)
        this.position.x += this.forward.x * travel
        this.position.y += this.forward.y * travel
        this.position.z += this.forward.z * travel
        this.orientation.yaw = Math.atan2(this.forward.x, this.forward.z)
        remaining -= travel

        if (travel >= distance - 1e-4) {
          this.waypointIndex = (this.waypointIndex + 1) % this.waypoints.length
        }
      }
    },
  }
}
