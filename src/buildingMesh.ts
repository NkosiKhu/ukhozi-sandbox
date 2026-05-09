import * as THREE from 'three'
import type { BuildingInstance } from './types'

export function buildBuildingMesh(buildings: BuildingInstance[]): THREE.InstancedMesh {
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const material = new THREE.MeshLambertMaterial({ color: 0x9eb3c7 })
  const mesh = new THREE.InstancedMesh(geometry, material, buildings.length)
  const matrix = new THREE.Matrix4()

  buildings.forEach((building, index) => {
    const y = building.height * 0.3
    matrix.compose(
      new THREE.Vector3(building.x, y, building.z),
      new THREE.Quaternion(),
      new THREE.Vector3(building.width, building.height, building.depth)
    )
    mesh.setMatrixAt(index, matrix)
  })

  mesh.instanceMatrix.needsUpdate = true
  return mesh
}
