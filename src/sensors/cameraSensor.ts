import * as THREE from 'three'
import type { CameraSensor, CameraSensorConfig, DroneSnapshot } from './types'
import type { WaypointPosition } from '../simulation/types'

const CAPTURE_WIDTH = 640
const CAPTURE_HEIGHT = 360

export interface CameraSensorController {
  sensor: CameraSensor
  camera: THREE.PerspectiveCamera
  updatePose(pose: {
    position: WaypointPosition
    forward: WaypointPosition | THREE.Vector3
    cameraOrientation?: { panDeg: number; tiltDeg: number }
  }): void
  captureNow(pose: {
    position: WaypointPosition
    forward: WaypointPosition | THREE.Vector3
    cameraOrientation?: { panDeg: number; tiltDeg: number }
  }): void
  dispose(): void
}

export function createCameraSensorController(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  sensorId: string,
  config: CameraSensorConfig,
  onSnapshot: (snapshot: DroneSnapshot) => void
): CameraSensorController {
  const sensor: CameraSensor = {
    id: sensorId,
    type: 'camera',
    config,
  }

  const camera = new THREE.PerspectiveCamera(config.fovDeg, config.aspect, 0.1, 4000)
  const renderTarget = new THREE.WebGLRenderTarget(CAPTURE_WIDTH, CAPTURE_HEIGHT)
  const pixelBuffer = new Uint8Array(CAPTURE_WIDTH * CAPTURE_HEIGHT * 4)
  const canvas = document.createElement('canvas')
  canvas.width = CAPTURE_WIDTH
  canvas.height = CAPTURE_HEIGHT
  const context = canvas.getContext('2d')

  const updateCamera = (pose: {
    position: WaypointPosition
    forward: WaypointPosition | THREE.Vector3
    cameraOrientation?: { panDeg: number; tiltDeg: number }
  }) => {
    camera.position.set(pose.position.x, pose.position.y, pose.position.z)

    const orientation = pose.cameraOrientation ?? config.orientation
    const panRad = THREE.MathUtils.degToRad(orientation.panDeg)
    const tiltRad = THREE.MathUtils.degToRad(orientation.tiltDeg)
    const horizontal = new THREE.Vector3(pose.forward.x, 0, pose.forward.z).normalize()
    const right = new THREE.Vector3(horizontal.z, 0, -horizontal.x).normalize()
    const lookDirection = horizontal.clone()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), panRad)
      .multiplyScalar(Math.cos(tiltRad))
      .add(new THREE.Vector3(0, Math.sin(tiltRad), 0))
      .normalize()

    camera.up.copy(right).cross(lookDirection).normalize()
    camera.lookAt(
      pose.position.x + lookDirection.x * 50,
      pose.position.y + lookDirection.y * 50,
      pose.position.z + lookDirection.z * 50
    )
  }

  const capture = (pose: {
    position: WaypointPosition
    forward: WaypointPosition | THREE.Vector3
    cameraOrientation?: { panDeg: number; tiltDeg: number }
  }) => {
    if (!context) return
    updateCamera(pose)
    const previousTarget = renderer.getRenderTarget()
    renderer.setRenderTarget(renderTarget)
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(renderTarget, 0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT, pixelBuffer)
    renderer.setRenderTarget(previousTarget)

    const imageData = context.createImageData(CAPTURE_WIDTH, CAPTURE_HEIGHT)
    for (let y = 0; y < CAPTURE_HEIGHT; y++) {
      const srcRow = CAPTURE_HEIGHT - 1 - y
      for (let x = 0; x < CAPTURE_WIDTH; x++) {
        const src = (srcRow * CAPTURE_WIDTH + x) * 4
        const dst = (y * CAPTURE_WIDTH + x) * 4
        imageData.data[dst] = pixelBuffer[src]
        imageData.data[dst + 1] = pixelBuffer[src + 1]
        imageData.data[dst + 2] = pixelBuffer[src + 2]
        imageData.data[dst + 3] = 255
      }
    }
    context.putImageData(imageData, 0, 0)
    onSnapshot({
      id: crypto.randomUUID(),
      timestampMs: Date.now(),
      imageUrl: canvas.toDataURL('image/jpeg', 0.82),
    })
  }

  return {
    sensor,
    camera,
    updatePose(pose) {
      updateCamera(pose)
    },
    captureNow(pose) {
      capture(pose)
    },
    dispose() {
      renderTarget.dispose()
    },
  }
}
