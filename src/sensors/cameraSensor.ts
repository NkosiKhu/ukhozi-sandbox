import * as THREE from 'three'
import { resolveSensorPose } from './poseResolver'
import type { CameraSensorManifest, DroneSnapshot, SensorOrientation } from './types'
import type { SimulationAgentSnapshot } from '../simulation/world'

const CAPTURE_WIDTH = 640
const CAPTURE_HEIGHT = 360
const SCENE_LAYER = 0

export interface CameraSensorController {
  sensor: CameraSensorManifest
  camera: THREE.PerspectiveCamera
  updatePose(agent: SimulationAgentSnapshot, orientation?: SensorOrientation): void
  captureNow(agent: SimulationAgentSnapshot, orientation: SensorOrientation): DroneSnapshot | null
  dispose(): void
}

export function createCameraSensorController(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  sensor: CameraSensorManifest
): CameraSensorController {
  const nearPlane = sensor.mount === 'sensor_mount' ? 1 : 0.05
  const camera = new THREE.PerspectiveCamera(sensor.config.fovDeg, sensor.config.aspect, nearPlane, 4000)
  camera.layers.disableAll()
  camera.layers.enable(SCENE_LAYER)
  const renderTarget = new THREE.WebGLRenderTarget(CAPTURE_WIDTH, CAPTURE_HEIGHT)
  const pixelBuffer = new Uint8Array(CAPTURE_WIDTH * CAPTURE_HEIGHT * 4)
  const canvas = document.createElement('canvas')
  canvas.width = CAPTURE_WIDTH
  canvas.height = CAPTURE_HEIGHT
  const context = canvas.getContext('2d')

  const updateCamera = (agent: SimulationAgentSnapshot, orientation?: SensorOrientation) => {
    const resolved = resolveSensorPose({
      position: agent.position,
      orientation: agent.orientation,
    }, sensor, orientation)
    camera.position.set(resolved.position.x, resolved.position.y, resolved.position.z)
    camera.up.set(resolved.up.x, resolved.up.y, resolved.up.z)
    camera.lookAt(
      resolved.position.x + resolved.forward.x * 50,
      resolved.position.y + resolved.forward.y * 50,
      resolved.position.z + resolved.forward.z * 50
    )
  }

  const capture = (agent: SimulationAgentSnapshot, orientation: SensorOrientation): DroneSnapshot | null => {
    if (!context) return null
    updateCamera(agent, orientation)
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
    return {
      id: crypto.randomUUID(),
      timestampMs: Date.now(),
      imageUrl: canvas.toDataURL('image/jpeg', 0.82),
    }
  }

  return {
    sensor,
    camera,
    updatePose(agent, orientation) {
      updateCamera(agent, orientation)
    },
    captureNow(agent, orientation) {
      return capture(agent, orientation)
    },
    dispose() {
      renderTarget.dispose()
    },
  }
}
