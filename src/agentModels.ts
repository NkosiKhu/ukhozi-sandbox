import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { SensorOffset } from './sensors/types'
import type { AgentModality } from './simulation/types'

const AGENT_MODEL_URLS: Record<AgentModality, string> = {
  fixed_wing: '/models/fixed-wing.glb',
  quadcopter: '/models/quadcopter.glb',
  agv: '/models/agv.glb',
}

const AGENT_MODEL_VISUAL_YAW_CORRECTION_RAD: Record<AgentModality, number> = {
  fixed_wing: 0,
  quadcopter: 0,
  agv: 0,
}

export interface AgentModelTemplate {
  scene: THREE.Object3D
  animations: THREE.AnimationClip[]
  mountOffsetsM: Record<string, SensorOffset>
}

export type AgentModelLibrary = Record<AgentModality, AgentModelTemplate>

export interface AgentVisualInstance {
  modality: AgentModality
  object: THREE.Object3D
  model: THREE.Object3D
  mixer: THREE.AnimationMixer | null
}

let agentModelLibraryPromise: Promise<AgentModelLibrary> | null = null

export function loadAgentModelLibrary(): Promise<AgentModelLibrary> {
  if (!agentModelLibraryPromise) {
    const loader = new GLTFLoader()
    agentModelLibraryPromise = Promise.all([
      loadAgentModelTemplate(loader, 'fixed_wing'),
      loadAgentModelTemplate(loader, 'quadcopter'),
      loadAgentModelTemplate(loader, 'agv'),
    ]).then(([fixedWing, quadcopter, agv]) => ({
      fixed_wing: fixedWing,
      quadcopter,
      agv,
    }))
  }
  return agentModelLibraryPromise
}

export function createAgentVisual(modality: AgentModality, library: AgentModelLibrary): AgentVisualInstance {
  const template = library[modality]
  const object = new THREE.Group()
  const model = template.scene.clone(true)
  model.rotation.y = AGENT_MODEL_VISUAL_YAW_CORRECTION_RAD[modality]
  object.add(model)

  model.traverse((node) => {
    node.layers.set(0)
    if (!(node instanceof THREE.Mesh)) return
    node.castShadow = false
    node.receiveShadow = true
  })

  let mixer: THREE.AnimationMixer | null = null
  if (modality === 'quadcopter' && template.animations.length > 0) {
    mixer = new THREE.AnimationMixer(model)
    for (const clip of template.animations) {
      const action = mixer.clipAction(clip)
      action.setLoop(THREE.LoopRepeat, Infinity)
      action.play()
    }
  }

  return {
    modality,
    object,
    model,
    mixer,
  }
}

async function loadAgentModelTemplate(loader: GLTFLoader, modality: AgentModality): Promise<AgentModelTemplate> {
  const gltf = await loader.loadAsync(AGENT_MODEL_URLS[modality])
  const scene = gltf.scene
  scene.updateMatrixWorld(true)
  return {
    scene,
    animations: gltf.animations.map((clip) => clip.clone()),
    mountOffsetsM: extractMountOffsets(scene),
  }
}

function extractMountOffsets(scene: THREE.Object3D): Record<string, SensorOffset> {
  const mountOffsetsM: Record<string, SensorOffset> = {}
  scene.traverse((node) => {
    if (!node.name || node instanceof THREE.Mesh) return
    mountOffsetsM[node.name] = modelLocalToBodyOffset(node.position)
  })
  return mountOffsetsM
}

function modelLocalToBodyOffset(position: THREE.Vector3): SensorOffset {
  return {
    x: -position.z,
    y: position.x,
    z: position.y,
  }
}
