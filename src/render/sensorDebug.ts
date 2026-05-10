import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'

export interface CameraFrustumDebug {
  object: LineSegments2
  updateFromCamera(camera: THREE.PerspectiveCamera): void
  updateResolution(width: number, height: number): void
  dispose(): void
}

export function createCameraFrustumDebug(
  camera: THREE.PerspectiveCamera,
  viewport: { width: number; height: number },
  options?: {
    length?: number
    color?: number
    lineWidth?: number
  }
): CameraFrustumDebug {
  const length = options?.length ?? 20
  const color = options?.color ?? 0x33e0ff
  const lineWidth = options?.lineWidth ?? 4
  const geometry = new LineSegmentsGeometry()
  const material = new LineMaterial({
    color,
    linewidth: lineWidth,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.95,
  })
  material.resolution.set(viewport.width, viewport.height)
  const object = new LineSegments2(geometry, material)
  object.renderOrder = 999

  const updateFromCamera = (activeCamera: THREE.PerspectiveCamera) => {
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(activeCamera.fov * 0.5)) * length
    const halfWidth = halfHeight * activeCamera.aspect

    const corners = [
      new THREE.Vector3(-halfWidth, halfHeight, -length),
      new THREE.Vector3(halfWidth, halfHeight, -length),
      new THREE.Vector3(halfWidth, -halfHeight, -length),
      new THREE.Vector3(-halfWidth, -halfHeight, -length),
    ]
    const topCenter = new THREE.Vector3(0, halfHeight, -length)
    const vertices = [
      new THREE.Vector3(0, 0, 0), corners[0],
      new THREE.Vector3(0, 0, 0), corners[1],
      new THREE.Vector3(0, 0, 0), corners[2],
      new THREE.Vector3(0, 0, 0), corners[3],
      corners[0], corners[1],
      corners[1], corners[2],
      corners[2], corners[3],
      corners[3], corners[0],
      new THREE.Vector3(0, 0, 0), topCenter,
    ]

    geometry.setPositions(vertices.flatMap((vertex) => [vertex.x, vertex.y, vertex.z]))
    object.position.copy(activeCamera.position)
    object.quaternion.copy(activeCamera.quaternion)
  }

  updateFromCamera(camera)

  return {
    object,
    updateFromCamera,
    updateResolution(width, height) {
      material.resolution.set(width, height)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
