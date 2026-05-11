import * as THREE from 'three'
import type { Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import helpTextureUrl from '../assets/help_texture.webp'
import type { BuildingInstance } from '../types'
import type { WorldObjectiveDataset } from '../world/objectives'
import { createFireEffect, loadFireEffectAssets, type FireEffectAssets } from './fireEffect'

interface RubbleMeshTemplate {
  geometry: THREE.BufferGeometry
  material: THREE.Material | THREE.Material[]
  normalizedMatrix: THREE.Matrix4
}

interface RubbleTemplate {
  sourceHeight: number
  meshes: RubbleMeshTemplate[]
}

export interface ObjectiveRenderAssets {
  helpTexture: Texture | null
  fireEffect: FireEffectAssets
  rubble: RubbleTemplate | null
}

export async function loadObjectiveRenderAssets(): Promise<ObjectiveRenderAssets> {
  const loader = new THREE.TextureLoader()
  const helpTexture = await loader.loadAsync(helpTextureUrl).catch(() => null)
  if (helpTexture) {
    helpTexture.colorSpace = THREE.SRGBColorSpace
  }
  const rubble = await loadRubbleTemplate().catch((error) => {
    console.warn('[objectiveRender] failed to load rubble.glb, falling back to spheres', error)
    return null
  })
  return {
    helpTexture,
    fireEffect: await loadFireEffectAssets(),
    rubble,
  }
}

async function loadRubbleTemplate(): Promise<RubbleTemplate> {
  const gltfLoader = new GLTFLoader()
  const gltf = await gltfLoader.loadAsync('/models/rubble.glb')
  const scene = gltf.scene
  scene.updateMatrixWorld(true)

  const bounds = new THREE.Box3().setFromObject(scene)
  const sourceHeight = bounds.max.y - bounds.min.y
  if (sourceHeight <= 0) {
    throw new Error('rubble.glb has no measurable height')
  }

  const anchor = new THREE.Vector3(
    (bounds.min.x + bounds.max.x) * 0.5,
    bounds.min.y,
    (bounds.min.z + bounds.max.z) * 0.5
  )
  const anchorMatrix = new THREE.Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z)

  const meshes: RubbleMeshTemplate[] = []
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const geometry = node.geometry.clone()
    const material = Array.isArray(node.material)
      ? node.material.map((entry) => entry.clone())
      : node.material.clone()
    const normalizedMatrix = new THREE.Matrix4().multiplyMatrices(anchorMatrix, node.matrixWorld)
    meshes.push({ geometry, material, normalizedMatrix })
  })

  if (meshes.length === 0) {
    throw new Error('rubble.glb contains no meshes')
  }

  return { sourceHeight, meshes }
}

export function buildObjectiveRender(
  objectives: WorldObjectiveDataset,
  assets: ObjectiveRenderAssets,
  buildings: BuildingInstance[],
  metersPerUnit: number,
  roadLiftUnits = 0
): { object: THREE.Group; update(elapsedSeconds: number): void; dispose(): void } {
  const group = new THREE.Group()
  const worldVisuals = new THREE.Group()
  const debugVisuals = new THREE.Group()
  group.add(worldVisuals, debugVisuals)
  const disposables: Array<THREE.BufferGeometry | THREE.Material | Texture> = []
  if (assets.helpTexture) disposables.push(assets.helpTexture)
  disposables.push(
    assets.fireEffect.baseFlameTexture,
    assets.fireEffect.brightFlameTexture,
    assets.fireEffect.emberTexture,
    assets.fireEffect.smokeTexture
  )
  const fireEffects: Array<ReturnType<typeof createFireEffect>> = []
  const buildingById = new Map(buildings.map((building) => [building.id, building]))
  const tallestBuildingHeight = buildings.reduce((maxHeight, building) => Math.max(maxHeight, building.realizedHeight), 0)
  const zoneColumnRadius = 24 / metersPerUnit
  const zoneColumnHeight = 320 / metersPerUnit

  const commandZoneGeometry = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true)
  const commandZoneMaterial = new THREE.MeshBasicMaterial({
    color: 0xff3344,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  disposables.push(commandZoneGeometry, commandZoneMaterial)
  const commandZone = new THREE.Mesh(commandZoneGeometry, commandZoneMaterial)
  commandZone.position.set(
    objectives.commandCenter.worldPosition.x,
    zoneColumnHeight * 0.5,
    objectives.commandCenter.worldPosition.z
  )
  commandZone.scale.set(zoneColumnRadius, zoneColumnHeight, zoneColumnRadius)
  debugVisuals.add(commandZone)

  if (objectives.buildingHazards.some((hazard) => hazard.type === 'fire')) {
    const fireHazards = objectives.buildingHazards.filter((hazard) => hazard.type === 'fire')
    for (const hazard of fireHazards) {
      const building = buildingById.get(hazard.buildingId)
      const buildingRise = (building?.realizedHeight ?? 0) * 0.66
      const globalRise = tallestBuildingHeight * 0.66
      const plumeRise = Math.max(buildingRise, globalRise)
      const effect = createFireEffect(hazard.worldPosition, plumeRise, metersPerUnit, assets.fireEffect)
      fireEffects.push(effect)
      worldVisuals.add(effect.object)
    }
  }

  if (objectives.roadHazards.length > 0) {
    if (assets.rubble) {
      const rubbleScale = 1 / metersPerUnit
      const translationMatrix = new THREE.Matrix4()
      const scaleMatrix = new THREE.Matrix4().makeScale(rubbleScale, rubbleScale, rubbleScale)
      const instanceMatrix = new THREE.Matrix4()
      for (const meshTemplate of assets.rubble.meshes) {
        const instancedMesh = new THREE.InstancedMesh(
          meshTemplate.geometry,
          meshTemplate.material,
          objectives.roadHazards.length
        )
        objectives.roadHazards.forEach((hazard, index) => {
          translationMatrix.makeTranslation(hazard.worldPosition.x, hazard.worldPosition.y + roadLiftUnits, hazard.worldPosition.z)
          instanceMatrix.multiplyMatrices(translationMatrix, scaleMatrix)
          instanceMatrix.multiply(meshTemplate.normalizedMatrix)
          instancedMesh.setMatrixAt(index, instanceMatrix)
        })
        instancedMesh.instanceMatrix.needsUpdate = true
        instancedMesh.castShadow = false
        instancedMesh.receiveShadow = true
        worldVisuals.add(instancedMesh)
      }
    } else {
      const debrisGeometry = new THREE.SphereGeometry(2.5 / metersPerUnit, 18, 18)
      const debrisMaterial = new THREE.MeshBasicMaterial({ color: 0xff4fd8 })
      disposables.push(debrisGeometry, debrisMaterial)
      const mesh = new THREE.InstancedMesh(debrisGeometry, debrisMaterial, objectives.roadHazards.length)
      const matrix = new THREE.Matrix4()
      objectives.roadHazards.forEach((hazard, index) => {
        matrix.makeTranslation(hazard.worldPosition.x, 2.5 / metersPerUnit, hazard.worldPosition.z)
        mesh.setMatrixAt(index, matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
      worldVisuals.add(mesh)
    }
  }

  if (objectives.connectivityZones.length > 0) {
    const baseGeometry = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true)
    const zoneMaterial = new THREE.MeshBasicMaterial({
      color: 0x3ad7ff,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    disposables.push(baseGeometry, zoneMaterial)
    const mesh = new THREE.InstancedMesh(baseGeometry, zoneMaterial, objectives.connectivityZones.length)
    const matrix = new THREE.Matrix4()
    const scale = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    objectives.connectivityZones.forEach((zone, index) => {
      scale.set(zone.radius, zone.renderHeight, zone.radius)
      matrix.compose(
        new THREE.Vector3(zone.worldPosition.x, zone.renderHeight * 0.5, zone.worldPosition.z),
        quaternion,
        scale
      )
      mesh.setMatrixAt(index, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    debugVisuals.add(mesh)
  }

  if (objectives.buildingHazards.some((hazard) => hazard.type === 'help')) {
    const helpHazards = objectives.buildingHazards.filter((hazard) => hazard.type === 'help')
    const width = 12 / metersPerUnit
    const depth = width * (1080 / 1920)
    const height = 1.6 / metersPerUnit
    const helpGeometry = new THREE.BoxGeometry(width, height, depth)
    const helpMaterials = [
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      assets.helpTexture
        ? new THREE.MeshBasicMaterial({ color: 0xffffff, map: assets.helpTexture })
        : new THREE.MeshBasicMaterial({ color: 0xffffff }),
      new THREE.MeshBasicMaterial({ color: 0xf5f5f5 }),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    ]
    disposables.push(helpGeometry, ...helpMaterials)
    const mesh = new THREE.InstancedMesh(helpGeometry, helpMaterials, helpHazards.length)
    const matrix = new THREE.Matrix4()
    helpHazards.forEach((hazard, index) => {
      matrix.makeTranslation(hazard.worldPosition.x, hazard.worldPosition.y + height * 0.5, hazard.worldPosition.z)
      mesh.setMatrixAt(index, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    worldVisuals.add(mesh)
  }

  return {
    object: group,
    update(elapsedSeconds) {
      for (const effect of fireEffects) effect.update(elapsedSeconds)
    },
    dispose() {
      for (const effect of fireEffects) effect.dispose()
      for (const disposable of disposables) {
        if (disposable instanceof THREE.Texture) {
          disposable.dispose()
          continue
        }
        disposable.dispose()
      }
    },
  }
}
