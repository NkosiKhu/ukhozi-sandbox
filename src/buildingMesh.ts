import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { BuildingInstance, BuildingVariant } from './types'

const BUILDING_MODEL_URLS: Record<BuildingVariant, string> = {
  skinny: '/models/buildings/skinny.glb',
  jutty: '/models/buildings/jutty.glb',
}

interface VariantMeshTemplate {
  geometry: THREE.BufferGeometry
  material: THREE.Material | THREE.Material[]
  normalizedMatrix: THREE.Matrix4
}

interface VariantTemplate {
  sourceHeight: number
  meshes: VariantMeshTemplate[]
}

export type BuildingModelLibrary = Record<BuildingVariant, VariantTemplate>

let buildingModelLibraryPromise: Promise<BuildingModelLibrary> | null = null

export function loadBuildingModelLibrary(): Promise<BuildingModelLibrary> {
  if (!buildingModelLibraryPromise) {
    const loader = new GLTFLoader()
    buildingModelLibraryPromise = Promise.all([
      loadVariantTemplate(loader, 'skinny'),
      loadVariantTemplate(loader, 'jutty'),
    ]).then(([skinny, jutty]) => ({ skinny, jutty }))
  }
  return buildingModelLibraryPromise
}

export function buildBuildingMesh(buildings: BuildingInstance[], modelLibrary: BuildingModelLibrary): THREE.Group {
  const group = new THREE.Group()
  if (buildings.length === 0) return group

  for (const variant of ['skinny', 'jutty'] as const) {
    const template = modelLibrary[variant]
    const variantBuildings = buildings.filter((building) => building.variant === variant)
    if (variantBuildings.length === 0) continue

    const totalInstances = variantBuildings.reduce((sum, building) => sum + building.stackCount, 0)
    if (totalInstances === 0) continue

    for (const meshTemplate of template.meshes) {
      const instancedMesh = new THREE.InstancedMesh(meshTemplate.geometry, meshTemplate.material, totalInstances)
      let instanceIndex = 0
      const translationMatrix = new THREE.Matrix4()
      const scaleMatrix = new THREE.Matrix4()
      const instanceMatrix = new THREE.Matrix4()

      for (const building of variantBuildings) {
        const scale = building.moduleHeight / template.sourceHeight
        scaleMatrix.makeScale(scale, scale, scale)
        for (let level = 0; level < building.stackCount; level++) {
          translationMatrix.makeTranslation(building.x, level * building.moduleHeight, building.z)
          instanceMatrix.multiplyMatrices(translationMatrix, scaleMatrix)
          instanceMatrix.multiply(meshTemplate.normalizedMatrix)
          instancedMesh.setMatrixAt(instanceIndex, instanceMatrix)
          instanceIndex += 1
        }
      }

      instancedMesh.instanceMatrix.needsUpdate = true
      instancedMesh.castShadow = false
      instancedMesh.receiveShadow = true
      group.add(instancedMesh)
    }
  }

  return group
}

async function loadVariantTemplate(loader: GLTFLoader, variant: BuildingVariant): Promise<VariantTemplate> {
  const gltf = await loader.loadAsync(BUILDING_MODEL_URLS[variant])
  const scene = gltf.scene
  scene.updateMatrixWorld(true)

  const bounds = new THREE.Box3().setFromObject(scene)
  const sourceHeight = bounds.max.y - bounds.min.y
  if (sourceHeight <= 0) {
    throw new Error(`Building model "${variant}" has no measurable height`)
  }

  const anchor = new THREE.Vector3(
    (bounds.min.x + bounds.max.x) * 0.5,
    bounds.min.y,
    (bounds.min.z + bounds.max.z) * 0.5
  )
  const anchorMatrix = new THREE.Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z)
  const meshes: VariantMeshTemplate[] = []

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
    throw new Error(`Building model "${variant}" contains no meshes`)
  }

  console.log(`[buildings] ${variant} material inspection`, meshes.flatMap((meshTemplate, meshIndex) => {
    const materials = Array.isArray(meshTemplate.material) ? meshTemplate.material : [meshTemplate.material]
    return materials.map((material, materialIndex) => {
      const pbr = material as THREE.MeshStandardMaterial
      return {
        meshIndex,
        materialIndex,
        type: material.type,
        name: material.name || '',
        roughness: 'roughness' in pbr ? pbr.roughness : null,
        metalness: 'metalness' in pbr ? pbr.metalness : null,
        envMapIntensity: 'envMapIntensity' in pbr ? pbr.envMapIntensity : null,
        roughnessMap: 'roughnessMap' in pbr ? Boolean(pbr.roughnessMap) : null,
        metalnessMap: 'metalnessMap' in pbr ? Boolean(pbr.metalnessMap) : null,
        normalMap: 'normalMap' in pbr ? Boolean(pbr.normalMap) : null,
      }
    })
  }))

  return { sourceHeight, meshes }
}
