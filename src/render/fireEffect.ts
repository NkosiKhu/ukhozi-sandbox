import * as THREE from 'three'
import baseFlameUrl from '../assets/base_flame.png'
import brightFlameUrl from '../assets/bright_flame.png'
import emberUrl from '../assets/ember.png'

export interface FireEffectAssets {
  baseFlameTexture: THREE.Texture
  brightFlameTexture: THREE.Texture
  emberTexture: THREE.Texture
  smokeTexture: THREE.Texture
}

export interface FireEffectController {
  object: THREE.Group
  update(elapsedSeconds: number): void
  dispose(): void
}

export interface FireEffectConfig {
  flameHeightFactor: number
  minFlameHeightM: number
  baseCount: number
  baseFrameRate: number
  baseScaleMinM: number
  baseScaleMaxM: number
  baseScaleYFactor: number
  baseOpacityMin: number
  baseOpacityMax: number
  baseWobbleMinM: number
  baseWobbleMaxM: number
  baseSpreadFactor: number
  baseRiseMinM: number
  baseRiseMaxM: number
  baseCycleLiftMinM: number
  baseCycleLiftMaxM: number
  brightCount: number
  brightFrameRate: number
  brightScaleMinM: number
  brightScaleMaxM: number
  brightScaleYFactor: number
  brightOpacityMin: number
  brightOpacityMax: number
  brightWobbleMinM: number
  brightWobbleMaxM: number
  brightSpreadFactor: number
  brightRiseMinM: number
  brightRiseMaxM: number
  brightCycleLiftMinM: number
  brightCycleLiftMaxM: number
  emberCount: number
  emberScaleMinM: number
  emberScaleMaxM: number
  emberOpacityMin: number
  emberOpacityMax: number
  emberWobbleMinM: number
  emberWobbleMaxM: number
  emberSpreadFactor: number
  emberRiseMinM: number
  emberRiseMaxM: number
  emberCycleLiftMinM: number
  emberCycleLiftMaxM: number
  smokeCount: number
  smokeOpacity: number
  smokeScaleMinM: number
  smokeScaleMaxM: number
  smokeRiseMinM: number
  smokeRiseMaxM: number
  smokeWobbleMinM: number
  smokeWobbleMaxM: number
}

export const DEFAULT_FIRE_EFFECT_CONFIG: FireEffectConfig = {
  flameHeightFactor: 0.38,
  minFlameHeightM: 11,
  baseCount: 9,
  baseFrameRate: 18,
  baseScaleMinM: 6.8,
  baseScaleMaxM: 19.3,
  baseScaleYFactor: 2.05,
  baseOpacityMin: 1,
  baseOpacityMax: 0.98,
  baseWobbleMinM: 0.65,
  baseWobbleMaxM: 1.6,
  baseSpreadFactor: 1.27,
  baseRiseMinM: 0.2,
  baseRiseMaxM: 16,
  baseCycleLiftMinM: 0.2,
  baseCycleLiftMaxM: 0.8,
  brightCount: 7,
  brightFrameRate: 8,
  brightScaleMinM: 5,
  brightScaleMaxM: 9,
  brightScaleYFactor: 2.35,
  brightOpacityMin: 1,
  brightOpacityMax: 1,
  brightWobbleMinM: 0.35,
  brightWobbleMaxM: 0.95,
  brightSpreadFactor: 1.39,
  brightRiseMinM: 0,
  brightRiseMaxM: 16,
  brightCycleLiftMinM: 1.6,
  brightCycleLiftMaxM: 4.8,
  emberCount: 12,
  emberScaleMinM: 1.2,
  emberScaleMaxM: 2.6,
  emberOpacityMin: 0.24,
  emberOpacityMax: 0.72,
  emberWobbleMinM: 1.4,
  emberWobbleMaxM: 3.6,
  emberSpreadFactor: 0.95,
  emberRiseMinM: 3.5,
  emberRiseMaxM: 8.5,
  emberCycleLiftMinM: 0.4,
  emberCycleLiftMaxM: 1.2,
  smokeCount: 14,
  smokeOpacity: 1,
  smokeScaleMinM: 17.3,
  smokeScaleMaxM: 40,
  smokeRiseMinM: 6.5,
  smokeRiseMaxM: 18,
  smokeWobbleMinM: 0.5,
  smokeWobbleMaxM: 3.8,
}

interface AnimatedLayer {
  sprite: THREE.Sprite
  material: THREE.SpriteMaterial
  map: THREE.Texture
  frames: number
  frameRate: number
  phase: number
  anchorX: number
  anchorZ: number
  baseY: number
  rise: number
  wobbleX: number
  wobbleZ: number
  baseScaleX: number
  baseScaleY: number
  scaleJitter: number
  opacityMin: number
  opacityMax: number
  rotationSpeed: number
  columns: number
  rows: number
  cycleLift: number
}

interface SmokeLayer {
  sprite: THREE.Sprite
  material: THREE.SpriteMaterial
  baseY: number
  rise: number
  wobbleX: number
  wobbleZ: number
  scale: number
  phase: number
  speed: number
}

export async function loadFireEffectAssets(): Promise<FireEffectAssets> {
  const loader = new THREE.TextureLoader()
  const [baseFlameTexture, brightFlameTexture, emberTexture] = await Promise.all([
    loader.loadAsync(baseFlameUrl),
    loader.loadAsync(brightFlameUrl),
    loader.loadAsync(emberUrl),
  ])
  prepareTexture(baseFlameTexture)
  prepareTexture(brightFlameTexture)
  prepareTexture(emberTexture)
  return {
    baseFlameTexture,
    brightFlameTexture,
    emberTexture,
    smokeTexture: createSmokeTexture(),
  }
}

export function createFireEffect(
  anchor: { x: number; y: number; z: number },
  plumeRise: number,
  metersPerUnit: number,
  assets: FireEffectAssets,
  config: FireEffectConfig = DEFAULT_FIRE_EFFECT_CONFIG
): FireEffectController {
  const group = new THREE.Group()
  const animatedLayers: AnimatedLayer[] = []
  const smokeLayers: SmokeLayer[] = []
  const disposables: Array<THREE.Material | THREE.Texture> = []
  const height = Math.max(plumeRise, config.minFlameHeightM / metersPerUnit)
  const flameHeight = Math.max(height * config.flameHeightFactor, config.minFlameHeightM / metersPerUnit)

  addAnimatedFlameLayers(group, animatedLayers, disposables, anchor, metersPerUnit, assets.baseFlameTexture, {
    count: config.baseCount,
    frames: 18,
    columns: 8,
    rows: 4,
    frameRate: config.baseFrameRate,
    scaleXRange: [config.baseScaleMinM, config.baseScaleMaxM],
    scaleYFactor: config.baseScaleYFactor,
    opacityRange: [config.baseOpacityMin, config.baseOpacityMax],
    wobbleRange: [config.baseWobbleMinM, config.baseWobbleMaxM],
    ySpread: flameHeight * config.baseSpreadFactor,
    riseRange: [config.baseRiseMinM, config.baseRiseMaxM],
    rotationRange: [0.2, 0.65],
    cycleLiftRange: [config.baseCycleLiftMinM, config.baseCycleLiftMaxM],
  })

  addAnimatedFlameLayers(group, animatedLayers, disposables, anchor, metersPerUnit, assets.brightFlameTexture, {
    count: config.brightCount,
    frames: 16,
    columns: 4,
    rows: 4,
    frameRate: config.brightFrameRate,
    scaleXRange: [config.brightScaleMinM, config.brightScaleMaxM],
    scaleYFactor: config.brightScaleYFactor,
    opacityRange: [config.brightOpacityMin, config.brightOpacityMax],
    wobbleRange: [config.brightWobbleMinM, config.brightWobbleMaxM],
    ySpread: flameHeight * config.brightSpreadFactor,
    riseRange: [config.brightRiseMinM, config.brightRiseMaxM],
    rotationRange: [0.25, 0.9],
    additive: true,
    cycleLiftRange: [config.brightCycleLiftMinM, config.brightCycleLiftMaxM],
  })

  addAnimatedFlameLayers(group, animatedLayers, disposables, anchor, metersPerUnit, assets.emberTexture, {
    count: config.emberCount,
    frames: 1,
    columns: 1,
    rows: 1,
    frameRate: 1.5,
    scaleXRange: [config.emberScaleMinM, config.emberScaleMaxM],
    scaleYFactor: 1.0,
    opacityRange: [config.emberOpacityMin, config.emberOpacityMax],
    wobbleRange: [config.emberWobbleMinM, config.emberWobbleMaxM],
    ySpread: height * config.emberSpreadFactor,
    riseRange: [config.emberRiseMinM, config.emberRiseMaxM],
    rotationRange: [0.0, 0.45],
    additive: true,
    color: 0xffb366,
    cycleLiftRange: [config.emberCycleLiftMinM, config.emberCycleLiftMaxM],
  })

  const smokeMaterial = new THREE.SpriteMaterial({
    map: assets.smokeTexture,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    opacity: config.smokeOpacity,
  })
  disposables.push(smokeMaterial)

  for (let index = 0; index < config.smokeCount; index++) {
    const sprite = new THREE.Sprite(smokeMaterial.clone())
    const t = index / Math.max(1, config.smokeCount - 1)
    const scale = THREE.MathUtils.lerp(config.smokeScaleMinM / metersPerUnit, config.smokeScaleMaxM / metersPerUnit, t)
    const y = anchor.y + THREE.MathUtils.lerp(flameHeight * 0.9, height, t)
    sprite.position.set(anchor.x, y, anchor.z)
    sprite.scale.set(scale, scale * 1.25, 1)
    group.add(sprite)
    smokeLayers.push({
      sprite,
      material: sprite.material as THREE.SpriteMaterial,
      baseY: y,
      rise: THREE.MathUtils.lerp(config.smokeRiseMinM, config.smokeRiseMaxM, t) / metersPerUnit,
      wobbleX: THREE.MathUtils.lerp(config.smokeWobbleMinM, config.smokeWobbleMaxM, t) / metersPerUnit * (index % 2 === 0 ? 1 : -1),
      wobbleZ: THREE.MathUtils.lerp(config.smokeWobbleMinM * 0.78, config.smokeWobbleMaxM * 0.78, t) / metersPerUnit * (index % 3 === 0 ? -1 : 1),
      scale,
      phase: index * 0.55,
      speed: 0.45 + t * 1.05,
    })
  }

  return {
    object: group,
    update(elapsedSeconds) {
      for (const layer of animatedLayers) {
        const drift = elapsedSeconds * layer.frameRate + layer.phase
        const wobble = Math.sin(elapsedSeconds * 1.8 + layer.phase)
        const pulse = 0.82 + layer.scaleJitter * (0.5 + 0.5 * Math.sin(elapsedSeconds * 3.1 + layer.phase))
        const cycleProgress = layer.frames > 1 ? (drift % layer.frames) / layer.frames : 0.5 + 0.5 * Math.sin(elapsedSeconds * 1.6 + layer.phase)
        layer.sprite.position.set(
          layer.anchorX + layer.wobbleX * wobble,
          layer.baseY + layer.cycleLift * cycleProgress + layer.rise * (0.55 + 0.65 * Math.sin(elapsedSeconds * 1.8 + layer.phase)),
          layer.anchorZ + layer.wobbleZ * Math.cos(elapsedSeconds * 1.15 + layer.phase)
        )
        layer.sprite.scale.set(layer.baseScaleX * pulse * 1.16, layer.baseScaleY * pulse * 1.22, 1)
        layer.material.opacity = THREE.MathUtils.lerp(layer.opacityMin, layer.opacityMax, 0.5 + 0.5 * Math.sin(elapsedSeconds * 2.4 + layer.phase))
        layer.material.rotation = elapsedSeconds * layer.rotationSpeed + layer.phase
        if (layer.frames > 1) {
          const frameIndex = Math.floor(drift) % layer.frames
          const column = frameIndex % layer.columns
          const row = Math.floor(frameIndex / layer.columns)
          layer.map.offset.x = column / layer.columns
          layer.map.offset.y = 1 - (row + 1) / layer.rows
        }
      }

      for (const layer of smokeLayers) {
        const drift = elapsedSeconds * layer.speed + layer.phase
        const pulse = 0.9 + 0.18 * (0.5 + 0.5 * Math.sin(drift * 0.85))
        layer.sprite.position.set(
          anchor.x + layer.wobbleX * Math.sin(drift * 0.45),
          layer.baseY + layer.rise * Math.sin(drift),
          anchor.z + layer.wobbleZ * Math.cos(drift * 0.4)
        )
        layer.sprite.scale.set(layer.scale * pulse, layer.scale * 1.25 * pulse, 1)
        layer.material.opacity = THREE.MathUtils.clamp(0.1 + (layer.baseY - anchor.y) / height * 0.32, 0.1, 0.42)
      }
    },
    dispose() {
      for (const layer of animatedLayers) layer.map.dispose()
      for (const disposable of disposables) disposable.dispose()
      for (const layer of smokeLayers) layer.material.dispose()
    },
  }
}

function addAnimatedFlameLayers(
  group: THREE.Group,
  layers: AnimatedLayer[],
  disposables: Array<THREE.Material | THREE.Texture>,
  anchor: { x: number; y: number; z: number },
  metersPerUnit: number,
  sourceTexture: THREE.Texture,
  options: {
    count: number
    frames: number
    columns: number
    rows: number
    frameRate: number
    scaleXRange: [number, number]
    scaleYFactor: number
    opacityRange: [number, number]
    wobbleRange: [number, number]
    ySpread: number
    riseRange: [number, number]
    rotationRange: [number, number]
    cycleLiftRange: [number, number]
    additive?: boolean
    color?: number
  }
) {
  for (let index = 0; index < options.count; index++) {
    const map = sourceTexture.clone()
    prepareTexture(map)
    map.repeat.set(1 / options.columns, 1 / options.rows)
    const startFrame = index % options.frames
    map.offset.set(startFrame % options.columns / options.columns, 1 - (Math.floor(startFrame / options.columns) + 1) / options.rows)
    const material = new THREE.SpriteMaterial({
      map,
      color: options.color ?? 0xffffff,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.08,
      blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      opacity: options.opacityRange[1],
    })
    const sprite = new THREE.Sprite(material)
    const scaleX = THREE.MathUtils.lerp(options.scaleXRange[0], options.scaleXRange[1], index / Math.max(1, options.count - 1)) / metersPerUnit
    const scaleY = scaleX * options.scaleYFactor
    const baseY = anchor.y + (index / Math.max(1, options.count - 1)) * options.ySpread
    sprite.position.set(anchor.x, baseY, anchor.z)
    sprite.scale.set(scaleX, scaleY, 1)
    group.add(sprite)
    layers.push({
      sprite,
      material,
      map,
      frames: options.frames,
      frameRate: options.frameRate,
      phase: index * 0.73,
      anchorX: anchor.x,
      anchorZ: anchor.z,
      baseY,
      rise: THREE.MathUtils.lerp(options.riseRange[0], options.riseRange[1], (index + 1) / options.count) / metersPerUnit,
      wobbleX: THREE.MathUtils.lerp(options.wobbleRange[0], options.wobbleRange[1], (index + 1) / options.count) / metersPerUnit * (index % 2 === 0 ? 1 : -1),
      wobbleZ: THREE.MathUtils.lerp(options.wobbleRange[0], options.wobbleRange[1], (index + 1) / options.count) / metersPerUnit * (index % 3 === 0 ? -1 : 1),
      baseScaleX: scaleX,
      baseScaleY: scaleY,
      scaleJitter: 0.18 + (index / Math.max(1, options.count - 1)) * 0.12,
      opacityMin: options.opacityRange[0],
      opacityMax: options.opacityRange[1],
      rotationSpeed: THREE.MathUtils.lerp(options.rotationRange[0], options.rotationRange[1], (index + 1) / options.count),
      columns: options.columns,
      rows: options.rows,
      cycleLift: THREE.MathUtils.lerp(options.cycleLiftRange[0], options.cycleLiftRange[1], (index + 1) / options.count) / metersPerUnit,
    })
    disposables.push(material, map)
  }
}

function prepareTexture(texture: THREE.Texture) {
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.needsUpdate = true
}

function createSmokeTexture(): THREE.Texture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Failed to create smoke texture')
  const gradient = context.createRadialGradient(size * 0.5, size * 0.5, 0, size * 0.5, size * 0.5, size * 0.5)
  gradient.addColorStop(0, 'rgba(245,245,245,0.5)')
  gradient.addColorStop(0.28, 'rgba(120,120,120,0.34)')
  gradient.addColorStop(0.62, 'rgba(45,45,45,0.22)')
  gradient.addColorStop(1, 'rgba(20,20,20,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
