import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildBuildingMesh, loadBuildingModelLibrary } from '../buildingMesh'
import type { BuildingInstance } from '../types'
import {
  createFireEffect,
  DEFAULT_FIRE_EFFECT_CONFIG,
  loadFireEffectAssets,
  type FireEffectConfig,
  type FireEffectController,
} from '../render/fireEffect'

const JUTTY_MODULE_HEIGHT_M = 10.8
const JUTTY_STACK_COUNT = 7
const JUTTY_BUILDING: BuildingInstance = {
  id: 'fire-lab-jutty',
  x: 0,
  z: 0,
  width: 20,
  depth: 20,
  height: JUTTY_MODULE_HEIGHT_M * JUTTY_STACK_COUNT,
  targetHeight: 68,
  realizedHeight: JUTTY_MODULE_HEIGHT_M * JUTTY_STACK_COUNT,
  variant: 'jutty',
  moduleHeight: JUTTY_MODULE_HEIGHT_M,
  stackCount: JUTTY_STACK_COUNT,
}

type FireConfigKey = keyof FireEffectConfig

interface FireSliderDefinition {
  key: FireConfigKey
  label: string
  min: number
  max: number
  step: number
}

const FIRE_GROUPS: Array<{ title: string; sliders: FireSliderDefinition[] }> = [
  {
    title: 'Global',
    sliders: [
      { key: 'flameHeightFactor', label: 'Flame Height Factor', min: 0.05, max: 0.8, step: 0.01 },
      { key: 'minFlameHeightM', label: 'Min Flame Height', min: 2, max: 40, step: 0.5 },
    ],
  },
  {
    title: 'Base Flame',
    sliders: [
      { key: 'baseCount', label: 'Count', min: 1, max: 20, step: 1 },
      { key: 'baseFrameRate', label: 'Frame Rate', min: 1, max: 40, step: 1 },
      { key: 'baseScaleMinM', label: 'Scale Min', min: 1, max: 24, step: 0.25 },
      { key: 'baseScaleMaxM', label: 'Scale Max', min: 1, max: 32, step: 0.25 },
      { key: 'baseScaleYFactor', label: 'Y Scale', min: 0.5, max: 8, step: 0.05 },
      { key: 'baseOpacityMin', label: 'Opacity Min', min: 0, max: 1, step: 0.01 },
      { key: 'baseOpacityMax', label: 'Opacity Max', min: 0, max: 1, step: 0.01 },
      { key: 'baseWobbleMinM', label: 'Wobble Min', min: 0, max: 8, step: 0.05 },
      { key: 'baseWobbleMaxM', label: 'Wobble Max', min: 0, max: 12, step: 0.05 },
      { key: 'baseSpreadFactor', label: 'Spread Factor', min: 0, max: 1.5, step: 0.01 },
      { key: 'baseRiseMinM', label: 'Rise Min', min: 0, max: 10, step: 0.1 },
      { key: 'baseRiseMaxM', label: 'Rise Max', min: 0, max: 16, step: 0.1 },
      { key: 'baseCycleLiftMinM', label: 'Cycle Lift Min', min: 0, max: 8, step: 0.05 },
      { key: 'baseCycleLiftMaxM', label: 'Cycle Lift Max', min: 0, max: 12, step: 0.05 },
    ],
  },
  {
    title: 'Bright Flame',
    sliders: [
      { key: 'brightCount', label: 'Count', min: 1, max: 20, step: 1 },
      { key: 'brightFrameRate', label: 'Frame Rate', min: 1, max: 40, step: 1 },
      { key: 'brightScaleMinM', label: 'Scale Min', min: 1, max: 24, step: 0.25 },
      { key: 'brightScaleMaxM', label: 'Scale Max', min: 1, max: 28, step: 0.25 },
      { key: 'brightScaleYFactor', label: 'Y Scale', min: 0.5, max: 8, step: 0.05 },
      { key: 'brightOpacityMin', label: 'Opacity Min', min: 0, max: 1, step: 0.01 },
      { key: 'brightOpacityMax', label: 'Opacity Max', min: 0, max: 1, step: 0.01 },
      { key: 'brightWobbleMinM', label: 'Wobble Min', min: 0, max: 8, step: 0.05 },
      { key: 'brightWobbleMaxM', label: 'Wobble Max', min: 0, max: 12, step: 0.05 },
      { key: 'brightSpreadFactor', label: 'Spread Factor', min: 0, max: 1.5, step: 0.01 },
      { key: 'brightRiseMinM', label: 'Rise Min', min: 0, max: 10, step: 0.1 },
      { key: 'brightRiseMaxM', label: 'Rise Max', min: 0, max: 16, step: 0.1 },
      { key: 'brightCycleLiftMinM', label: 'Cycle Lift Min', min: 0, max: 10, step: 0.05 },
      { key: 'brightCycleLiftMaxM', label: 'Cycle Lift Max', min: 0, max: 16, step: 0.05 },
    ],
  },
  {
    title: 'Embers',
    sliders: [
      { key: 'emberCount', label: 'Count', min: 0, max: 24, step: 1 },
      { key: 'emberScaleMinM', label: 'Scale Min', min: 0.1, max: 8, step: 0.1 },
      { key: 'emberScaleMaxM', label: 'Scale Max', min: 0.1, max: 10, step: 0.1 },
      { key: 'emberOpacityMin', label: 'Opacity Min', min: 0, max: 1, step: 0.01 },
      { key: 'emberOpacityMax', label: 'Opacity Max', min: 0, max: 1, step: 0.01 },
      { key: 'emberWobbleMinM', label: 'Wobble Min', min: 0, max: 12, step: 0.1 },
      { key: 'emberWobbleMaxM', label: 'Wobble Max', min: 0, max: 18, step: 0.1 },
      { key: 'emberSpreadFactor', label: 'Spread Factor', min: 0, max: 1.5, step: 0.01 },
      { key: 'emberRiseMinM', label: 'Rise Min', min: 0, max: 16, step: 0.1 },
      { key: 'emberRiseMaxM', label: 'Rise Max', min: 0, max: 24, step: 0.1 },
      { key: 'emberCycleLiftMinM', label: 'Cycle Lift Min', min: 0, max: 8, step: 0.05 },
      { key: 'emberCycleLiftMaxM', label: 'Cycle Lift Max', min: 0, max: 12, step: 0.05 },
    ],
  },
  {
    title: 'Smoke',
    sliders: [
      { key: 'smokeCount', label: 'Count', min: 0, max: 24, step: 1 },
      { key: 'smokeOpacity', label: 'Opacity', min: 0, max: 1, step: 0.01 },
      { key: 'smokeScaleMinM', label: 'Scale Min', min: 1, max: 24, step: 0.25 },
      { key: 'smokeScaleMaxM', label: 'Scale Max', min: 1, max: 40, step: 0.25 },
      { key: 'smokeRiseMinM', label: 'Rise Min', min: 0, max: 12, step: 0.1 },
      { key: 'smokeRiseMaxM', label: 'Rise Max', min: 0, max: 18, step: 0.1 },
      { key: 'smokeWobbleMinM', label: 'Wobble Min', min: 0, max: 10, step: 0.1 },
      { key: 'smokeWobbleMaxM', label: 'Wobble Max', min: 0, max: 16, step: 0.1 },
    ],
  },
]

export function FireLab() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fireConfigRef = useRef<FireEffectConfig>(DEFAULT_FIRE_EFFECT_CONFIG)
  const fireConfigDirtyRef = useRef(false)
  const [fireConfig, setFireConfig] = useState<FireEffectConfig>(DEFAULT_FIRE_EFFECT_CONFIG)
  const sliderGroups = useMemo(() => FIRE_GROUPS, [])

  useEffect(() => {
    fireConfigRef.current = fireConfig
    fireConfigDirtyRef.current = true
  }, [fireConfig])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    renderer.setClearColor(0x08111a)

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(0x08111a, 0.0014)

    const camera = new THREE.PerspectiveCamera(52, canvas.clientWidth / canvas.clientHeight, 0.1, 2000)
    camera.position.set(48, 62, 94)

    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.target.set(0, 28, 0)
    controls.update()

    scene.add(new THREE.AmbientLight(0xcfe3ff, 0.9))
    const keyLight = new THREE.DirectionalLight(0xfff0ce, 1.5)
    keyLight.position.set(90, 120, 40)
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0xff7f32, 0.8)
    rimLight.position.set(-40, 35, 50)
    scene.add(rimLight)

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(140, 80),
      new THREE.MeshLambertMaterial({ color: 0x274334 })
    )
    ground.rotation.x = -Math.PI / 2
    scene.add(ground)

    const grid = new THREE.GridHelper(180, 18, 0xff4fd8, 0x45626f)
    grid.position.y = 0.04
    scene.add(grid)

    let disposed = false
    let animationFrame = 0
    let currentFire: FireEffectController | null = null
    const cleanupFns: Array<() => void> = []

    const fireAnchor = {
      x: JUTTY_BUILDING.width * 0.32,
      y: (JUTTY_BUILDING.stackCount - 2) * JUTTY_BUILDING.moduleHeight + JUTTY_BUILDING.moduleHeight * 0.18,
      z: 0,
    }

    const rebuildFire = async (assets: Awaited<ReturnType<typeof loadFireEffectAssets>>) => {
      if (currentFire) {
        scene.remove(currentFire.object)
        currentFire.dispose()
      }
      currentFire = createFireEffect(
        fireAnchor,
        JUTTY_BUILDING.realizedHeight * 0.66,
        1,
        assets,
        fireConfigRef.current,
      )
      scene.add(currentFire.object)
    }

    Promise.all([loadBuildingModelLibrary(), loadFireEffectAssets()]).then(async ([buildingLibrary, fireAssets]) => {
      if (disposed) return
      const buildingMesh = buildBuildingMesh([JUTTY_BUILDING], buildingLibrary)
      scene.add(buildingMesh)
      await rebuildFire(fireAssets)

      const resize = () => {
        const width = canvas.clientWidth
        const height = canvas.clientHeight
        renderer.setSize(width, height, false)
        camera.aspect = width / Math.max(height, 1)
        camera.updateProjectionMatrix()
      }

      const clock = new THREE.Clock()
      const renderLoop = () => {
        if (disposed) return
        if (fireConfigDirtyRef.current) {
          fireConfigDirtyRef.current = false
          rebuildFire(fireAssets).catch(() => {})
        }
        controls.update()
        currentFire?.update(clock.getElapsedTime())
        renderer.render(scene, camera)
        animationFrame = window.requestAnimationFrame(renderLoop)
      }

      resize()
      renderLoop()
      window.addEventListener('resize', resize)

      cleanupFns.push(() => {
        window.removeEventListener('resize', resize)
      })
    })

    return () => {
      disposed = true
      window.cancelAnimationFrame(animationFrame)
      for (const cleanup of cleanupFns) cleanup()
      if (currentFire) {
        scene.remove(currentFire.object)
        currentFire.dispose()
      }
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry?.dispose()
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose())
          else object.material?.dispose()
        }
      })
      renderer.dispose()
      controls.dispose()
    }
  }, [])

  function updateConfig(key: FireConfigKey, value: number) {
    setFireConfig((current) => ({ ...current, [key]: value }))
  }

  return (
    <div className="fire-lab-shell">
      <canvas ref={canvasRef} className="scene-canvas" />
      <aside className="control-panel fire-lab-panel">
        <h1>Fire Lab</h1>
        <p>Route: <code>/fire</code></p>
        <p>Single <code>jutty</code> tower, fire one module below top.</p>
        {sliderGroups.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.sliders.map((slider) => (
              <RangeControl
                key={slider.key}
                label={slider.label}
                value={fireConfig[slider.key]}
                min={slider.min}
                max={slider.max}
                step={slider.step}
                onChange={(value) => updateConfig(slider.key, value)}
              />
            ))}
          </section>
        ))}
      </aside>
    </div>
  )
}

interface RangeControlProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}

function RangeControl({ label, value, min, max, step, onChange }: RangeControlProps) {
  const display = step >= 1 ? value.toFixed(0) : value.toFixed(step < 0.1 ? 2 : 1)
  return (
    <label className="range-control">
      <span>{label}</span>
      <strong>{display}</strong>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}
