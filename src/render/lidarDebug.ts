import * as THREE from 'three'

export interface LidarDebugFrame {
  rays: Array<{
    start: THREE.Vector3
    end: THREE.Vector3
  }>
  hitPoints: THREE.Vector3[]
}

export interface LidarDebugView {
  object: THREE.Group
  setLayer(layer: number): void
  update(frame: LidarDebugFrame): void
  dispose(): void
}

export function createLidarDebugView(options?: {
  rayColor?: number
  pointColor?: number
  pointSize?: number
}): LidarDebugView {
  const rayGeometry = new THREE.BufferGeometry()
  const rayMaterial = new THREE.LineBasicMaterial({
    color: options?.rayColor ?? 0xffa94d,
    transparent: true,
    opacity: 0.8,
  })
  const rayLines = new THREE.LineSegments(rayGeometry, rayMaterial)

  const pointGeometry = new THREE.BufferGeometry()
  const pointMaterial = new THREE.PointsMaterial({
    color: options?.pointColor ?? 0xff5533,
    size: options?.pointSize ?? 0.45,
    sizeAttenuation: true,
  })
  const points = new THREE.Points(pointGeometry, pointMaterial)

  const object = new THREE.Group()
  object.add(rayLines)
  object.add(points)

  return {
    object,
    setLayer(layer) {
      object.layers.set(layer)
      rayLines.layers.set(layer)
      points.layers.set(layer)
    },
    update(frame) {
      const rayPositions = frame.rays.flatMap((ray) => [
        ray.start.x, ray.start.y, ray.start.z,
        ray.end.x, ray.end.y, ray.end.z,
      ])
      rayGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rayPositions, 3))
      rayGeometry.computeBoundingSphere()

      const pointPositions = frame.hitPoints.flatMap((point) => [point.x, point.y, point.z])
      pointGeometry.setAttribute('position', new THREE.Float32BufferAttribute(pointPositions, 3))
      pointGeometry.computeBoundingSphere()
    },
    dispose() {
      rayGeometry.dispose()
      rayMaterial.dispose()
      pointGeometry.dispose()
      pointMaterial.dispose()
    },
  }
}
