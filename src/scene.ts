import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { FeatureCollection } from 'geojson'
import { buildRoadMesh } from './roadMesh'
import { buildBuildingMesh } from './buildingMesh'
import type { RoadFootprintResult } from './types'

const TERRAIN_SIZE = 600
const TERRAIN_SEGS = 120
const SUN_POS = new THREE.Vector3(300, 500, -150)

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

export function initScene(
  canvas: HTMLCanvasElement,
  controlsState: SceneControls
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
  console.log('[world] starting generation')
  fetch('/roads.geojson')
    .then((r) => r.json())
    .then((gj: FeatureCollection) => {
      if (disposed) return
      console.log('[world] roads loaded', gj.features.length)

      worker.onmessage = (event: MessageEvent<{
        type: 'phase' | 'done'
        phase?: string
        elapsedMs?: number
        details?: Record<string, number>
        result?: {
          metersPerUnit: number
          footprint: RoadFootprintResult
          buildings: Parameters<typeof buildBuildingMesh>[0]
        }
      }>) => {
        if (disposed) return

        const data = event.data
        if (data.type === 'phase') {
          console.log('[world]', data.phase, `${data.elapsedMs?.toFixed(1)}ms`, data.details ?? {})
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
        roads: gj,
      })
    })

  function onResize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize', onResize)

  let rafId: number
  function animate() {
    rafId = requestAnimationFrame(animate)
    controls.update()
    renderer.render(scene, camera)
  }
  animate()

  return () => {
    disposed = true
    worker.terminate()
    cancelAnimationFrame(rafId)
    window.removeEventListener('resize', onResize)
    renderer.dispose()
  }
}
