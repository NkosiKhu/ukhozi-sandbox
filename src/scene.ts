import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import type { FeatureCollection } from 'geojson'
import { createAgentVisual, loadAgentModelLibrary, type AgentModelLibrary, type AgentVisualInstance } from './agentModels'
import skyHdrUrl from './assets/qwantani_sunset_puresky_2k.hdr'
import { buildRoadMesh } from './roadMesh'
import { buildBuildingMesh, loadBuildingModelLibrary } from './buildingMesh'
import { buildObjectiveRender, loadObjectiveRenderAssets } from './render/objectiveRender'
import { createLidarDebugView } from './render/lidarDebug'
import { createCameraFrustumDebug } from './render/sensorDebug'
import type { SimulationCommand } from './simulation/commands'
import type { SimulationEventEmitter } from './simulation/events'
import { createCameraSensorController } from './sensors/cameraSensor'
import { createLidarSensorController } from './sensors/lidarSensor'
import type { CameraSensorManifest, LidarSensorManifest, SensorManifest, SensorOrientation } from './sensors/types'
import type { SimulationAgentSnapshot, SimulationTickResult } from './simulation/world'
import type { BuildingInstance, RoadFootprintResult } from './types'
import type { WorldObjectiveDataset } from './world/objectives'
import type { RoadGraph } from './world/roadGraph'

const TERRAIN_SIZE = 600
const TERRAIN_SEGS = 120
const AGENT_ALTITUDE_M = 200
const QUADCOPTER_SPEED_MPS = 30
const FIXED_WING_SPEED_MPS = 30
const SIM_TICK_MS = 500
const SCENE_LAYER = 0
const DEBUG_LAYER = 1
const INTERPOLATE_AGENT_VISUALS = true
const SHOW_AGENT_FORWARD_DEBUG = false
const AGENT_FORWARD_DEBUG_LENGTH = 14
const SHOW_GLB_FORWARD_DEBUG = false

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
  onCommandSinkReady?: (sink: (commands: SimulationCommand[]) => void) => void
}

export type ViewMode =
  | { kind: 'free' }
  | { kind: 'orbit-follow'; agentId: string }
  | { kind: 'sensor-pov'; agentId: string; sensorId: string }

export interface SceneRuntime {
  setViewMode(mode: ViewMode): void
  getViewMode(): ViewMode
  setDebugVisible(on: boolean): void
  dispose(): void
}

const ORBIT_FOLLOW_OFFSETS: Record<SimulationAgentSnapshot['modality'], readonly [number, number, number]> = {
  quadcopter: [0, 0.4, 0.02],
  fixed_wing: [0, 1.6, 0.05],
  agv: [0, 0.6, 0.05],
}

interface WorkerDoneResult {
  metersPerUnit: number
  footprint: RoadFootprintResult
  buildings: BuildingInstance[]
  objectives: WorldObjectiveDataset
  roadGraph: RoadGraph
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
): SceneRuntime {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(window.devicePixelRatio)
  renderer.setSize(canvas.clientWidth, canvas.clientHeight)
  renderer.setClearColor(0x87ceeb)
  const pmremGenerator = new THREE.PMREMGenerator(renderer)
  pmremGenerator.compileEquirectangularShader()

  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0xc9dff0, 0.0008)
  let environmentRenderTarget: THREE.WebGLRenderTarget | null = null
  let environmentSourceTexture: THREE.DataTexture | null = null

  const hemisphereLight = new THREE.HemisphereLight(0xdcecff, 0x4f5d3f, 1.35)
  scene.add(hemisphereLight)

  const keyLight = new THREE.DirectionalLight(0xfff1cf, 1.6)
  keyLight.position.set(220, 320, 140)
  scene.add(keyLight)

  const camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 3000)
  camera.position.set(0, 60, 90)
  camera.lookAt(0, 0, 0)
  camera.layers.enable(SCENE_LAYER)
  camera.layers.enable(DEBUG_LAYER)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08

  new RGBELoader().load(skyHdrUrl, (texture) => {
    if (disposed) {
      texture.dispose()
      return
    }
    environmentSourceTexture = texture
    environmentRenderTarget = pmremGenerator.fromEquirectangular(texture)
    scene.environment = environmentRenderTarget.texture
    scene.background = environmentRenderTarget.texture
    scene.backgroundBlurriness = 0.08
    scene.backgroundIntensity = 0.9
    scene.environmentIntensity = 0.9
  })

  const terrainGeometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGS, TERRAIN_SEGS)
  terrainGeometry.rotateX(-Math.PI / 2)
  const terrainPositions = terrainGeometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < terrainPositions.count; i++) terrainPositions.setY(i, 0)
  terrainPositions.needsUpdate = true
  terrainGeometry.computeVertexNormals()
  scene.add(new THREE.Mesh(terrainGeometry, new THREE.MeshLambertMaterial({
    color: 0x4a7c59,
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
  const agentVisuals = new Map<string, AgentVisualInstance>()
  const agentForwardDebugs = new Map<string, THREE.ArrowHelper>()
  const glbForwardDebugs = new Map<string, THREE.ArrowHelper>()
  const cameraControllers = new Map<string, ReturnType<typeof createCameraSensorController>>()
  const cameraSensorOwners = new Map<string, string>()
  const cameraDebugs = new Map<string, ReturnType<typeof createCameraFrustumDebug>>()
  const lidarControllers = new Map<string, ReturnType<typeof createLidarSensorController>>()
  const lidarDebugs = new Map<string, ReturnType<typeof createLidarDebugView>>()
  const cameraOrientations = new Map<string, SensorOrientation>()
  const lidarOrientations = new Map<string, SensorOrientation>()
  const debugMarkers = new Map<string, THREE.Mesh>()
  let targetMarker: THREE.Mesh | null = null
  let previousSnapshot: SimulationTickResult | null = null
  let currentSnapshot: SimulationTickResult | null = null
  let lastTickReceivedAtMs = 0
  let metersPerUnit = 1
  let buildingInstances: BuildingInstance[] = []
  let agentModelLibrary: AgentModelLibrary | null = null
  let objectiveRender: ReturnType<typeof buildObjectiveRender> | null = null
  const sceneStartedAtMs = performance.now()
  let previousFrameAtMs = performance.now()
  let viewMode: ViewMode = { kind: 'free' }
  let orbitInitializedForAgent: string | null = null
  let savedFov: number | null = null

  console.log('[world] starting generation')
  Promise.all([
    fetch('/roads.geojson').then((r) => r.json() as Promise<FeatureCollection>),
    loadAgentModelLibrary(),
    loadBuildingModelLibrary(),
    loadObjectiveRenderAssets(),
  ])
    .then(([gj, loadedAgentModelLibrary, buildingModelLibrary, objectiveAssets]) => {
      if (disposed) return
      agentModelLibrary = loadedAgentModelLibrary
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
            registerAgentSensors(data.event.agentId, data.event.modality, data.event.sensors)
          }
          runtimeOptions.eventEmitter.emit(data.event)
          return
        }

        if (!data.result) return

        console.log('[world] done', `${data.elapsedMs?.toFixed(1)}ms`, {
          polygons: data.result.footprint.polygons.length,
          buildings: data.result.buildings.length,
          objectives: data.result.objectives.buildingHazards.length
            + data.result.objectives.roadHazards.length
            + data.result.objectives.connectivityZones.length
            + 1,
        })
        console.log('[world] definition', {
          metersPerUnit: data.result.metersPerUnit,
          buildingCount: data.result.buildings.length,
          commandCenter: data.result.objectives.commandCenter,
          buildingHazards: data.result.objectives.buildingHazards,
          roadHazards: data.result.objectives.roadHazards,
          connectivityZones: data.result.objectives.connectivityZones,
        })
        metersPerUnit = data.result.metersPerUnit
        buildingInstances = data.result.buildings

        const roadMesh = buildRoadMesh(data.result.footprint, {
          roadLift: controlsState.roadLiftM / data.result.metersPerUnit,
          roadDepth: controlsState.roadDepthM / data.result.metersPerUnit,
          terrainY,
        })
        scene.add(new THREE.Mesh(
          roadMesh,
          new THREE.MeshLambertMaterial({ color: 0x5a5a5a, side: THREE.DoubleSide })
        ))
        scene.add(buildBuildingMesh(data.result.buildings, buildingModelLibrary))
        objectiveRender = buildObjectiveRender(data.result.objectives, objectiveAssets, data.result.buildings, data.result.metersPerUnit, controlsState.roadLiftM / data.result.metersPerUnit)
        objectiveRender.object.children[0]?.traverse((object) => object.layers.set(SCENE_LAYER))
        objectiveRender.object.children[1]?.traverse((object) => object.layers.set(DEBUG_LAYER))
        scene.add(objectiveRender.object)

        applySimulationSnapshot(data.result.snapshot)
        runtimeOptions.eventEmitter.emit({
          type: 'simulation_ready',
          worldTimeMs: data.result.snapshot.worldTimeMs,
          suggestedSpawn: data.result.suggestedSpawn ?? undefined,
          worldObjectives: data.result.objectives,
          roadGraph: data.result.roadGraph,
          metersPerUnit: data.result.metersPerUnit,
        })
        runtimeOptions.onCommandSinkReady?.((commands) => {
          for (const command of commands) {
            if (command.type === 'set_sensor_orientation') {
              cameraOrientations.set(command.sensorId, {
                panDeg: command.panDeg,
                tiltDeg: command.tiltDeg,
              })
              lidarOrientations.set(command.sensorId, {
                panDeg: command.panDeg,
                tiltDeg: command.tiltDeg,
              })
            }
            if (command.type === 'set_debug_marker') {
              upsertDebugMarker(command.markerId, command.position, command.color, command.radius)
            }
          }
          for (const command of commands) {
            if (command.type === 'set_debug_marker') continue
            worker.postMessage({ type: 'command', command })
          }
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
    .catch((error) => {
      console.error('[world] failed to initialize scene assets', error)
    })

  function registerAgentSensors(
    agentId: string,
    modality: SimulationAgentSnapshot['modality'],
    sensors: SensorManifest[]
  ) {
    for (const sensor of sensors) {
      const sceneSensor = resolveSceneSensorManifest(sensor, modality, agentModelLibrary, metersPerUnit)
      if (sceneSensor.type === 'camera') {
        if (cameraControllers.has(sceneSensor.sensorId)) continue
        const controller = createCameraSensorController(renderer, scene, sceneSensor as CameraSensorManifest)
        cameraControllers.set(sceneSensor.sensorId, controller)
        cameraSensorOwners.set(sceneSensor.sensorId, agentId)
        cameraOrientations.set(sceneSensor.sensorId, { ...sceneSensor.orientation })
        const debug = createCameraFrustumDebug(controller.camera, {
          width: canvas.clientWidth,
          height: canvas.clientHeight,
        }, {
          length: 5,
          color: 0x33e0ff,
          lineWidth: 2.5,
        })
        cameraDebugs.set(sceneSensor.sensorId, debug)
        debug.object.layers.set(DEBUG_LAYER)
        scene.add(debug.object)
        continue
      }
      if (lidarControllers.has(sceneSensor.sensorId)) continue
      const controller = createLidarSensorController(sceneSensor as LidarSensorManifest, buildingInstances, {
        terrainHeight: 0,
        gridCellSize: 40 / metersPerUnit,
      })
      lidarControllers.set(sceneSensor.sensorId, controller)
      lidarOrientations.set(sceneSensor.sensorId, { ...sceneSensor.orientation })
      const debug = createLidarDebugView()
      lidarDebugs.set(sceneSensor.sensorId, debug)
      debug.setLayer(DEBUG_LAYER)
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
        targetMarker.layers.set(DEBUG_LAYER)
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

    for (const batch of groupCaptureRequestsByWorldTime(snapshot.captureRequests)) {
      for (const request of batch) {
        const agent = findAgentSnapshot(snapshot.agents, request.agentId)
        if (!agent) continue
        if (request.sensor.type === 'camera') {
          const controller = cameraControllers.get(request.sensor.sensorId)
          if (!controller) continue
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
          continue
        }
        const controller = lidarControllers.get(request.sensor.sensorId)
        if (!controller) continue
        lidarOrientations.set(request.sensor.sensorId, { ...request.orientation })
        const scan = controller.captureNow(agent, request.orientation)
        lidarDebugs.get(request.sensor.sensorId)?.update({
          rays: scan.raySegments.map((segment) => ({
            start: segment.start,
            end: segment.end,
          })),
          hitPoints: scan.hitPointsWorld,
        })
        runtimeOptions.eventEmitter.emit({
          type: 'sensor_capture',
          worldTimeMs: request.worldTimeMs,
          agentId: request.agentId,
          sensorId: request.sensor.sensorId,
          sensorType: 'lidar',
          orientation: request.orientation,
          payload: {
            points: scan.pointsLocal,
          },
        })
      }
    }
  }

  function ensureAgentMesh(agent: SimulationAgentSnapshot) {
    if (agentVisuals.has(agent.id) || !agentModelLibrary) return
    const visual = createAgentVisual(agent.modality, agentModelLibrary)
    const agentScale = 1 / metersPerUnit
    visual.object.scale.setScalar(agentScale)
    applyAgentVisualPose(visual.object, agent)
    agentVisuals.set(agent.id, visual)
    scene.add(visual.object)
    if (SHOW_AGENT_FORWARD_DEBUG) {
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(agent.forward.x, agent.forward.y, agent.forward.z).normalize(),
        new THREE.Vector3(agent.position.x, agent.position.y, agent.position.z),
        AGENT_FORWARD_DEBUG_LENGTH,
        agent.modality === 'fixed_wing' ? 0xff6644 : agent.modality === 'quadcopter' ? 0x33ccff : 0xffdd55,
        3,
        1.5
      )
      arrow.layers.set(DEBUG_LAYER)
      agentForwardDebugs.set(agent.id, arrow)
      scene.add(arrow)
    }
    if (SHOW_GLB_FORWARD_DEBUG) {
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(agent.forward.x, agent.forward.y, agent.forward.z).normalize(),
        new THREE.Vector3(agent.position.x, agent.position.y, agent.position.z),
        AGENT_FORWARD_DEBUG_LENGTH,
        0x33ff66,
        3,
        1.5
      )
      arrow.layers.set(DEBUG_LAYER)
      glbForwardDebugs.set(agent.id, arrow)
      scene.add(arrow)
      updateGlbForwardDebug(agent.id)
    }
  }

  function upsertDebugMarker(
    markerId: string,
    position: { x: number; y: number; z: number },
    color = 0xff3366,
    radius = 2.2
  ) {
    let marker = debugMarkers.get(markerId)
    if (!marker) {
      marker = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 16, 16),
        new THREE.MeshBasicMaterial({ color })
      )
      marker.layers.set(DEBUG_LAYER)
      debugMarkers.set(markerId, marker)
      scene.add(marker)
    }
    marker.position.set(position.x, position.y, position.z)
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
    const deltaSeconds = frameDeltaSeconds()
    if (viewMode.kind !== 'sensor-pov') {
      controls.update()
    }
    applyInterpolatedAgentPoses()
    for (const visual of agentVisuals.values()) {
      visual.mixer?.update(deltaSeconds)
    }
    objectiveRender?.update((performance.now() - sceneStartedAtMs) / 1000)
    if (viewMode.kind === 'sensor-pov') {
      const sensorController = cameraControllers.get(viewMode.sensorId)
      if (sensorController) {
        camera.position.copy(sensorController.camera.position)
        camera.quaternion.copy(sensorController.camera.quaternion)
        camera.fov = sensorController.camera.fov
        camera.updateProjectionMatrix()
      }
    }
    renderer.render(scene, camera)
  }
  animate()

  function applyInterpolatedAgentPoses() {
    if (!currentSnapshot) return

    for (const agent of currentSnapshot.agents) {
      const visual = agentVisuals.get(agent.id)
      if (!visual) continue
      if (!INTERPOLATE_AGENT_VISUALS) {
        applyAgentVisualPose(visual.object, agent)
      } else {
        const previousAgent = findAgentSnapshot(previousSnapshot?.agents ?? [], agent.id)
        if (!previousAgent) {
          applyAgentVisualPose(visual.object, agent)
        } else {
          const elapsedMs = performance.now() - lastTickReceivedAtMs
          const alpha = THREE.MathUtils.clamp(elapsedMs / SIM_TICK_MS, 0, 1)
          applyInterpolatedAgentVisualPose(visual.object, previousAgent, agent, alpha)
        }
      }

      if (viewMode.kind === 'orbit-follow' && viewMode.agentId === agent.id) {
        if (orbitInitializedForAgent !== viewMode.agentId) {
          const offset = ORBIT_FOLLOW_OFFSETS[agent.modality]
          const agentPos = new THREE.Vector3(agent.position.x, agent.position.y, agent.position.z)
          const flatForward = new THREE.Vector3(agent.forward.x, 0, agent.forward.z)
          if (flatForward.lengthSq() > 1e-6) flatForward.normalize()
          else flatForward.set(0, 0, 1)
          controls.target.copy(agentPos)
          camera.position.set(
            agentPos.x - flatForward.x * offset[2],
            agentPos.y + offset[1],
            agentPos.z - flatForward.z * offset[2],
          )
          camera.lookAt(agentPos)
          orbitInitializedForAgent = viewMode.agentId
        } else {
          const delta = visual.object.position.clone().sub(controls.target)
          if (delta.lengthSq() > 0) {
            controls.target.add(delta)
            camera.position.add(delta)
          }
        }
      }
    }
  }

  function setViewMode(mode: ViewMode) {
    if (viewMode.kind === 'sensor-pov' && mode.kind !== 'sensor-pov' && savedFov !== null) {
      camera.fov = savedFov
      camera.updateProjectionMatrix()
      savedFov = null
    }

    if (mode.kind === 'free') {
      controls.enabled = true
      orbitInitializedForAgent = null
      camera.up.set(0, 1, 0)
      viewMode = mode
      return
    }

    if (mode.kind === 'orbit-follow') {
      controls.enabled = true
      if (orbitInitializedForAgent !== mode.agentId) {
        const agent = currentSnapshot ? findAgentSnapshot(currentSnapshot.agents, mode.agentId) : null
        if (agent) {
          const offset = ORBIT_FOLLOW_OFFSETS[agent.modality]
          const agentPos = new THREE.Vector3(agent.position.x, agent.position.y, agent.position.z)
          const flatForward = new THREE.Vector3(agent.forward.x, 0, agent.forward.z)
          if (flatForward.lengthSq() > 1e-6) flatForward.normalize()
          else flatForward.set(0, 0, 1)
          controls.target.copy(agentPos)
          camera.position.set(
            agentPos.x - flatForward.x * offset[2],
            agentPos.y + offset[1],
            agentPos.z - flatForward.z * offset[2],
          )
          camera.lookAt(agentPos)
          orbitInitializedForAgent = mode.agentId
        }
      }
      viewMode = mode
      return
    }

    if (mode.kind === 'sensor-pov') {
      if (savedFov === null) savedFov = camera.fov
      controls.enabled = false
      orbitInitializedForAgent = null
      camera.up.set(0, 1, 0)
      viewMode = mode
      return
    }
  }

  function frameDeltaSeconds(): number {
    const now = performance.now()
    const delta = (now - previousFrameAtMs) / 1000
    previousFrameAtMs = now
    return delta
  }

  function agvYOffset() {
    return controlsState.roadLiftM / metersPerUnit
  }

  function applyAgentVisualPose(object: THREE.Object3D, agent: SimulationAgentSnapshot) {
    const yLift = agent.modality === 'agv' ? agvYOffset() : 0
    object.position.set(agent.position.x, agent.position.y + yLift, agent.position.z)
    object.quaternion.copy(quaternionFromAgent(agent))
    updateAgentForwardDebug(agent)
  }

  function applyInterpolatedAgentVisualPose(
    object: THREE.Object3D,
    previousAgent: SimulationAgentSnapshot,
    agent: SimulationAgentSnapshot,
    alpha: number
  ) {
    const yLift = agent.modality === 'agv' ? agvYOffset() : 0
    object.position.set(
      THREE.MathUtils.lerp(previousAgent.position.x, agent.position.x, alpha),
      THREE.MathUtils.lerp(previousAgent.position.y, agent.position.y, alpha) + yLift,
      THREE.MathUtils.lerp(previousAgent.position.z, agent.position.z, alpha)
    )

    const previousQuaternion = quaternionFromAgent(previousAgent)
    const nextQuaternion = quaternionFromAgent(agent)
    object.quaternion.copy(previousQuaternion.slerp(nextQuaternion, alpha))
    updateAgentForwardDebug(agent)
  }

  function updateAgentForwardDebug(agent: SimulationAgentSnapshot) {
    const arrow = agentForwardDebugs.get(agent.id)
    if (!arrow) return
    const direction = new THREE.Vector3(agent.forward.x, agent.forward.y, agent.forward.z)
    if (direction.lengthSq() < 1e-8) return
    arrow.position.set(agent.position.x, agent.position.y, agent.position.z)
    arrow.setDirection(direction.normalize())
    arrow.setLength(AGENT_FORWARD_DEBUG_LENGTH, 3, 1.5)
    updateGlbForwardDebug(agent.id)
  }

  function updateGlbForwardDebug(agentId: string) {
    const arrow = glbForwardDebugs.get(agentId)
    const agent = currentSnapshot ? findAgentSnapshot(currentSnapshot.agents, agentId) : null
    if (!arrow || !agent) return
    const direction = new THREE.Vector3(agent.forward.x, agent.forward.y, agent.forward.z)
    if (direction.lengthSq() < 1e-8) return
    arrow.position.set(agent.position.x, agent.position.y, agent.position.z)
    arrow.setDirection(direction.normalize())
    arrow.setLength(AGENT_FORWARD_DEBUG_LENGTH, 3, 1.5)
  }

  function quaternionFromAgent(agent: SimulationAgentSnapshot): THREE.Quaternion {
    const forward = new THREE.Vector3(agent.forward.x, agent.forward.y, agent.forward.z)
    if (forward.lengthSq() < 1e-8) return new THREE.Quaternion()
    forward.normalize()

    const worldUp = new THREE.Vector3(0, 1, 0)
    const right = new THREE.Vector3().crossVectors(worldUp, forward)
    if (right.lengthSq() < 1e-8) {
      right.set(1, 0, 0)
    } else {
      right.normalize()
    }
    const up = new THREE.Vector3().crossVectors(forward, right).normalize()

    const base = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(right, up, forward)
    )

    const rollRad = THREE.MathUtils.degToRad(agent.orientation.rollDeg)
    const roll = new THREE.Quaternion().setFromAxisAngle(forward, -rollRad)

    return roll.multiply(base)
  }

  function dispose() {
    disposed = true
    worker.terminate()
    for (const visual of agentVisuals.values()) {
      scene.remove(visual.object)
    }
    for (const arrow of agentForwardDebugs.values()) {
      scene.remove(arrow)
    }
    for (const arrow of glbForwardDebugs.values()) {
      scene.remove(arrow)
    }
    for (const controller of cameraControllers.values()) controller.dispose()
    for (const debug of cameraDebugs.values()) {
      scene.remove(debug.object)
      debug.dispose()
    }
    for (const debug of lidarDebugs.values()) {
      scene.remove(debug.object)
      debug.dispose()
    }
    if (objectiveRender) {
      scene.remove(objectiveRender.object)
      objectiveRender.dispose()
    }
    for (const marker of debugMarkers.values()) {
      scene.remove(marker)
      marker.geometry.dispose()
      const material = marker.material
      if (Array.isArray(material)) {
        material.forEach((entry) => entry.dispose())
      } else {
        material.dispose()
      }
    }
    cancelAnimationFrame(rafId)
    window.removeEventListener('resize', onResize)
    scene.environment = null
    scene.background = null
    environmentRenderTarget?.dispose()
    environmentSourceTexture?.dispose()
    pmremGenerator.dispose()
    renderer.dispose()
  }

  return {
    setViewMode,
    getViewMode: () => viewMode,
    setDebugVisible(on: boolean) {
      if (on) camera.layers.enable(DEBUG_LAYER)
      else camera.layers.disable(DEBUG_LAYER)
    },
    dispose,
  }
}

function findAgentSnapshot(agents: SimulationAgentSnapshot[], agentId: string): SimulationAgentSnapshot | null {
  return agents.find((agent) => agent.id === agentId) ?? null
}

function groupCaptureRequestsByWorldTime(captureRequests: SimulationTickResult['captureRequests']) {
  const batches = new Map<number, SimulationTickResult['captureRequests']>()
  for (const request of captureRequests) {
    const batch = batches.get(request.worldTimeMs)
    if (batch) {
      batch.push(request)
    } else {
      batches.set(request.worldTimeMs, [request])
    }
  }
  return [...batches.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, batch]) => batch)
}

function resolveSceneSensorManifest(
  sensor: SensorManifest,
  modality: SimulationAgentSnapshot['modality'],
  agentModelLibrary: AgentModelLibrary | null,
  metersPerUnit: number
): SensorManifest {
  const mountOffsetM = agentModelLibrary?.[modality].mountOffsetsM[sensor.mount] ?? { x: 0, y: 0, z: 0 }
  return convertSensorManifestToSceneUnits({
    ...sensor,
    offset: {
      x: mountOffsetM.x + sensor.offset.x,
      y: mountOffsetM.y + sensor.offset.y,
      z: mountOffsetM.z + sensor.offset.z,
    },
  }, metersPerUnit)
}

function convertSensorManifestToSceneUnits(sensor: SensorManifest, metersPerUnit: number): SensorManifest {
  const scale = 1 / metersPerUnit
  if (sensor.type === 'camera') {
    return {
      ...sensor,
      offset: {
        x: sensor.offset.x * scale,
        y: sensor.offset.y * scale,
        z: sensor.offset.z * scale,
      },
      orientation: { ...sensor.orientation },
      config: { ...sensor.config },
    }
  }
  return {
    ...sensor,
    offset: {
      x: sensor.offset.x * scale,
      y: sensor.offset.y * scale,
      z: sensor.offset.z * scale,
    },
    orientation: { ...sensor.orientation },
    config: {
      ...sensor.config,
      maxRangeM: sensor.config.maxRangeM * scale,
      nearPlaneM: Math.max(sensor.mount === 'sensor_mount' ? 1 : 0, sensor.config.nearPlaneM) * scale,
    },
  }
}
