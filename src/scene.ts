import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { FeatureCollection } from 'geojson'
import { buildRoadMesh } from './roadMesh'
import { buildBuildingMesh } from './buildingMesh'
import { createCameraFrustumDebug } from './render/sensorDebug'
import type { SimulationCommand } from './simulation/commands'
import type { SimulationEventEmitter } from './simulation/events'
import { createCameraSensorController } from './sensors/cameraSensor'
import type { CameraSensorManifest, SensorOrientation } from './sensors/types'
import type { SimulationAgentSnapshot, SimulationTickResult } from './simulation/world'
import type { RoadFootprintResult } from './types'

const TERRAIN_SIZE = 600
const TERRAIN_SEGS = 120
const SUN_POS = new THREE.Vector3(300, 500, -150)
const AGENT_ALTITUDE_M = 200
const QUADCOPTER_SPEED_MPS = 30
const FIXED_WING_SPEED_MPS = 30
const SIM_TICK_MS = 500

export interface SceneControls {
  roadWidthM: number
  roadLiftM: number
  roadDepthM: number
  roadInsetM: number
  seed: number
  minimapMetersPerPixel: number
  buildingStepM: number
  buildingSizeM: number
  buildingMinHeightM: number
  buildingMaxHeightM: number
  buildingMinCenterDistanceM: number
  buildingRoadClearanceM: number
}

export interface SceneRuntimeOptions {
  eventEmitter: SimulationEventEmitter
  onCommandSinkReady?: (sink: (command: SimulationCommand) => void) => void
}

interface WorkerDoneResult {
  metersPerUnit: number
  footprint: RoadFootprintResult
  buildings: Parameters<typeof buildBuildingMesh>[0]
  suggestedSpawn: {
    lat: number
    lng: number
    alt: number
  } | null
  snapshot: SimulationTickResult
}

export function initScene(
  canvas: HTMLCanvasElement,
  controlsState: SceneControls,
  runtimeOptions: SceneRuntimeOptions
): () => void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(window.devicePixelRatio)
  renderer.setSize(canvas.clientWidth, canvas.clientHeight)
  renderer.setClearColor(0x87ceeb)

  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0xc9dff0, 0.0008)

  const camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 3000)
  camera.position.set(0, 280, 380)
  camera.lookAt(0, 0, 0)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08

  scene.add(new THREE.AmbientLight(0xddeeff, 0.7))
  const sunLight = new THREE.DirectionalLight(0xfff4cc, 1.4)
  sunLight.position.copy(SUN_POS)
  scene.add(sunLight)

  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(10, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xfffbe8 })
  )
  sunMesh.position.copy(SUN_POS)
  scene.add(sunMesh)

  const coronaMesh = new THREE.Mesh(
    new THREE.SphereGeometry(22, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xffee88, transparent: true, opacity: 0.12, side: THREE.BackSide })
  )
  coronaMesh.position.copy(SUN_POS)
  scene.add(coronaMesh)

  const terrainGeometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGS, TERRAIN_SEGS)
  terrainGeometry.rotateX(-Math.PI / 2)
  const terrainPositions = terrainGeometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < terrainPositions.count; i++) terrainPositions.setY(i, 0)
  terrainPositions.needsUpdate = true
  terrainGeometry.computeVertexNormals()
  scene.add(new THREE.Mesh(terrainGeometry, new THREE.MeshLambertMaterial({
    color: 0x4a7c59,
    transparent: true,
    opacity: 0.72,
  })))

  function terrainY(x: number, z: number): number {
    const half = TERRAIN_SIZE / 2
    const step = TERRAIN_SIZE / TERRAIN_SEGS
    const col = Math.max(0, Math.min(TERRAIN_SEGS, Math.round((x + half) / step)))
    const row = Math.max(0, Math.min(TERRAIN_SEGS, Math.round((z + half) / step)))
    return terrainPositions.getY(row * (TERRAIN_SEGS + 1) + col)
  }

  let disposed = false
  const worker = new Worker(new URL('./worldWorker.ts', import.meta.url), { type: 'module' })
  const agentMeshes = new Map<string, THREE.Mesh>()
  const cameraControllers = new Map<string, ReturnType<typeof createCameraSensorController>>()
  const cameraSensorOwners = new Map<string, string>()
  const cameraDebugs = new Map<string, ReturnType<typeof createCameraFrustumDebug>>()
  const cameraOrientations = new Map<string, SensorOrientation>()
  let targetMarker: THREE.Mesh | null = null
  let previousSnapshot: SimulationTickResult | null = null
  let currentSnapshot: SimulationTickResult | null = null
  let lastTickReceivedAtMs = 0

  console.log('[world] starting generation')
  fetch('/roads.geojson')
    .then((r) => r.json())
    .then((gj: FeatureCollection) => {
      if (disposed) return
      console.log('[world] roads loaded', gj.features.length)

      worker.onmessage = (event: MessageEvent<{
        type: 'phase' | 'done' | 'sim_tick' | 'sim_event'
        phase?: string
        elapsedMs?: number
        details?: Record<string, number>
        result?: WorkerDoneResult
        snapshot?: SimulationTickResult
        event?: import('./simulation/events').SimulationEvent | {
          type: 'error'
          message: string
        }
      }>) => {
        if (disposed) return
        const data = event.data

        if (data.type === 'phase') {
          console.log('[world]', data.phase, `${data.elapsedMs?.toFixed(1)}ms`, data.details ?? {})
          return
        }

        if (data.type === 'sim_tick') {
          if (!data.snapshot) return
          applySimulationSnapshot(data.snapshot)
          runtimeOptions.eventEmitter.emit({
            type: 'agent_tick',
            snapshot: data.snapshot,
          })
          return
        }

        if (data.type === 'sim_event') {
          if (!data.event) return
          if (data.event.type === 'agent_spawned') {
            registerAgentSensors(data.event.agentId, data.event.sensors)
          }
          runtimeOptions.eventEmitter.emit(data.event)
          return
        }

        if (!data.result) return

        console.log('[world] done', `${data.elapsedMs?.toFixed(1)}ms`, {
          polygons: data.result.footprint.polygons.length,
          buildings: data.result.buildings.length,
        })

        const roadMesh = buildRoadMesh(data.result.footprint, {
          roadLift: controlsState.roadLiftM / data.result.metersPerUnit,
          roadDepth: controlsState.roadDepthM / data.result.metersPerUnit,
          terrainY,
        })
        scene.add(new THREE.Mesh(
          roadMesh,
          new THREE.MeshLambertMaterial({ color: 0xf0c040, side: THREE.DoubleSide })
        ))
        scene.add(buildBuildingMesh(data.result.buildings))

        applySimulationSnapshot(data.result.snapshot)
        runtimeOptions.eventEmitter.emit({
          type: 'simulation_ready',
          worldTimeMs: data.result.snapshot.worldTimeMs,
          suggestedSpawn: data.result.suggestedSpawn ?? undefined,
        })
        runtimeOptions.onCommandSinkReady?.((command) => {
          if (command.type === 'set_sensor_orientation') {
            cameraOrientations.set(command.sensorId, {
              panDeg: command.panDeg,
              tiltDeg: command.tiltDeg,
            })
          }
          worker.postMessage({ type: 'command', command })
        })
      }

      worker.postMessage({
        type: 'generate',
        controls: {
          roadWidthM: controlsState.roadWidthM,
          roadInsetM: controlsState.roadInsetM,
          seed: controlsState.seed,
          minimapMetersPerPixel: controlsState.minimapMetersPerPixel,
          buildingStepM: controlsState.buildingStepM,
          buildingSizeM: controlsState.buildingSizeM,
          buildingMinHeightM: controlsState.buildingMinHeightM,
          buildingMaxHeightM: controlsState.buildingMaxHeightM,
          buildingMinCenterDistanceM: controlsState.buildingMinCenterDistanceM,
          buildingRoadClearanceM: controlsState.buildingRoadClearanceM,
        },
        simulation: {
          tickMs: SIM_TICK_MS,
          quadcopterSpeedMps: QUADCOPTER_SPEED_MPS,
          fixedWingSpeedMps: FIXED_WING_SPEED_MPS,
          quadcopterAltitudeM: AGENT_ALTITUDE_M,
          laneSpacingM: 20,
          marginM: 30,
          captureIntervalSec: 1,
        },
        roads: gj,
      })
    })

  function registerAgentSensors(agentId: string, sensors: import('./sensors/types').SensorManifest[]) {
    for (const sensor of sensors) {
      if (sensor.type !== 'camera' || cameraControllers.has(sensor.sensorId)) continue
      const controller = createCameraSensorController(renderer, scene, sensor as CameraSensorManifest)
      cameraControllers.set(sensor.sensorId, controller)
      cameraSensorOwners.set(sensor.sensorId, agentId)
      cameraOrientations.set(sensor.sensorId, { ...sensor.orientation })
      const debug = createCameraFrustumDebug(controller.camera, {
        width: canvas.clientWidth,
        height: canvas.clientHeight,
      }, {
        length: 5,
        color: 0x33e0ff,
        lineWidth: 2.5,
      })
      cameraDebugs.set(sensor.sensorId, debug)
      scene.add(debug.object)
    }
  }

  function applySimulationSnapshot(snapshot: SimulationTickResult) {
    previousSnapshot = currentSnapshot
    currentSnapshot = snapshot
    lastTickReceivedAtMs = performance.now()
    for (const agent of snapshot.agents) {
      ensureAgentMesh(agent)
      if (!targetMarker && agent.modality === 'fixed_wing' && agent.id === 'fixed-wing-1') {
        targetMarker = new THREE.Mesh(
          new THREE.SphereGeometry(2.2, 16, 16),
          new THREE.MeshBasicMaterial({ color: 0xff3366 })
        )
        targetMarker.position.set(agent.position.x, 0, agent.position.z)
        scene.add(targetMarker)
      }

      for (const [sensorId, ownerId] of cameraSensorOwners) {
        if (ownerId !== agent.id) continue
        const controller = cameraControllers.get(sensorId)
        if (!controller) continue
        controller.updatePose(agent, cameraOrientations.get(sensorId))
        cameraDebugs.get(sensorId)?.updateFromCamera(controller.camera)
      }
    }

    for (const request of snapshot.captureRequests) {
      if (request.sensor.type !== 'camera') continue
      const controller = cameraControllers.get(request.sensor.sensorId)
      const agent = findAgentSnapshot(snapshot.agents, request.agentId)
      if (!controller || !agent) continue
      cameraOrientations.set(request.sensor.sensorId, { ...request.orientation })
      const image = controller.captureNow(agent, request.orientation)
      cameraDebugs.get(request.sensor.sensorId)?.updateFromCamera(controller.camera)
      if (!image) continue
      runtimeOptions.eventEmitter.emit({
        type: 'sensor_capture',
        worldTimeMs: request.worldTimeMs,
        agentId: request.agentId,
        sensorId: request.sensor.sensorId,
        sensorType: 'camera',
        orientation: request.orientation,
        payload: {
          snapshot: image,
        },
      })
    }
  }

  function ensureAgentMesh(agent: SimulationAgentSnapshot) {
    if (agentMeshes.has(agent.id)) return
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0x8de8ff, emissive: 0x114455, metalness: 0.25, roughness: 0.35 })
    )
    mesh.position.set(agent.position.x, agent.position.y, agent.position.z)
    agentMeshes.set(agent.id, mesh)
    scene.add(mesh)
  }

  function onResize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    for (const debug of cameraDebugs.values()) {
      debug.updateResolution(w, h)
    }
  }
  window.addEventListener('resize', onResize)

  let rafId: number
  function animate() {
    rafId = requestAnimationFrame(animate)
    controls.update()
    applyInterpolatedAgentPoses()
    renderer.render(scene, camera)
  }
  animate()

  function applyInterpolatedAgentPoses() {
    if (!currentSnapshot) return

    for (const agent of currentSnapshot.agents) {
      const mesh = agentMeshes.get(agent.id)
      if (!mesh) continue
      const previousAgent = findAgentSnapshot(previousSnapshot?.agents ?? [], agent.id)
      if (!previousAgent) {
        mesh.position.set(agent.position.x, agent.position.y, agent.position.z)
        continue
      }

      const elapsedMs = performance.now() - lastTickReceivedAtMs
      const alpha = THREE.MathUtils.clamp(elapsedMs / SIM_TICK_MS, 0, 1)
      mesh.position.set(
        THREE.MathUtils.lerp(previousAgent.position.x, agent.position.x, alpha),
        THREE.MathUtils.lerp(previousAgent.position.y, agent.position.y, alpha),
        THREE.MathUtils.lerp(previousAgent.position.z, agent.position.z, alpha)
      )
    }
  }

  return () => {
    disposed = true
    worker.terminate()
    for (const controller of cameraControllers.values()) controller.dispose()
    for (const debug of cameraDebugs.values()) debug.dispose()
    cancelAnimationFrame(rafId)
    window.removeEventListener('resize', onResize)
    renderer.dispose()
  }
}

function findAgentSnapshot(agents: SimulationAgentSnapshot[], agentId: string): SimulationAgentSnapshot | null {
  return agents.find((agent) => agent.id === agentId) ?? null
}
