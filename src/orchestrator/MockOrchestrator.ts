import type { SimulationBridge } from '../bridge/simulationBridge'
import type { SimulationEventEmitter } from '../simulation/events'
import type { GeoPosition } from '../simulation/types'

export function attachMockOrchestrator(
  eventEmitter: SimulationEventEmitter,
  bridge: SimulationBridge
): () => void {
  let spawned = false
  const timers: number[] = []

  const unsubscribe = eventEmitter.subscribe((event) => {
    console.log('[mock-orchestrator:event]', event)

    if (event.type === 'simulation_ready' && !spawned) {
      spawned = true
      const start = event.suggestedSpawn ?? { lat: 0, lng: 0, alt: 100 }
      const spawnCommand = {
        type: 'spawn_agent' as const,
        modality: 'quadcopter' as const,
        start,
      }
      console.log('[mock-orchestrator:command]', spawnCommand)
      bridge.handleInboundCommand(spawnCommand)

      timers.push(window.setTimeout(() => {
        const next = moveEastMeters(start, 500)
        const waypointCommand = {
          type: 'set_waypoints' as const,
          agentId: 'quadcopter-1',
          waypoints: [next],
        }
        console.log('[mock-orchestrator:command]', waypointCommand)
        bridge.handleInboundCommand(waypointCommand)
      }, 3000))

      timers.push(window.setTimeout(() => {
        const tiltCommand = {
          type: 'set_sensor_orientation' as const,
          agentId: 'quadcopter-1',
          sensorId: 'quadcopter-camera-1',
          panDeg: 0,
          tiltDeg: -45,
        }
        console.log('[mock-orchestrator:command]', tiltCommand)
        bridge.handleInboundCommand(tiltCommand)
      }, 7000))
    }
  })

  return () => {
    unsubscribe()
    for (const timer of timers) window.clearTimeout(timer)
  }
}

function moveEastMeters(position: GeoPosition, meters: number): GeoPosition {
  const latRad = (position.lat * Math.PI) / 180
  const deltaLng = meters / (111_111 * Math.cos(latRad))
  return {
    lat: position.lat,
    lng: position.lng + deltaLng,
    alt: position.alt,
  }
}
