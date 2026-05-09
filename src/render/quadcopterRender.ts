import * as THREE from 'three'
import type { FlightPlan } from '../simulation/flightPlan'

export interface QuadcopterRenderObjects {
  droneMesh: THREE.Mesh
  pathLine: THREE.Line
  waypointGroup: THREE.Group
}

export function createQuadcopterRenderObjects(plan: FlightPlan): QuadcopterRenderObjects {
  const droneMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 20, 20),
    new THREE.MeshStandardMaterial({ color: 0x8de8ff, emissive: 0x114455, metalness: 0.25, roughness: 0.35 })
  )

  const pathPoints = plan.waypoints.map((waypoint) => new THREE.Vector3(waypoint.x, waypoint.y, waypoint.z))
  const pathGeometry = new THREE.BufferGeometry().setFromPoints(pathPoints)
  const pathLine = new THREE.Line(
    pathGeometry,
    new THREE.LineBasicMaterial({ color: 0x6fe7ff })
  )

  const waypointGroup = new THREE.Group()
  const waypointGeometry = new THREE.SphereGeometry(0.42, 10, 10)
  const waypointMaterial = new THREE.MeshBasicMaterial({ color: 0xffe082 })
  for (const waypoint of plan.waypoints) {
    const marker = new THREE.Mesh(waypointGeometry, waypointMaterial)
    marker.position.set(waypoint.x, waypoint.y, waypoint.z)
    waypointGroup.add(marker)
  }

  return { droneMesh, pathLine, waypointGroup }
}
