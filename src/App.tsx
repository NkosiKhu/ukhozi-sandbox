import { useEffect, useState } from 'react'
import { SimulationHost } from './app/SimulationHost'
import type { SceneControls } from './scene'
import { DroneGallery } from './ui/DroneGallery'
import { useDroneCaptures } from './ui/DroneCaptureContext'
import type { SimulationEvent } from './simulation/events'
import type { WaypointPosition } from './simulation/types'
import './App.css'

const DEFAULT_CONTROLS: SceneControls = {
  roadWidthM: 5,
  roadLiftM: 1,
  roadDepthM: 2,
  roadInsetM: 1,
  seed: 7,
  minimapMetersPerPixel: 4,
  buildingStepM: 10,
  buildingSizeM: 20,
  buildingMinHeightM: 20,
  buildingMaxHeightM: 80,
  buildingMinCenterDistanceM: 30,
  buildingRoadClearanceM: 20,
}

export default function App() {
  const [draftControls, setDraftControls] = useState<SceneControls>(DEFAULT_CONTROLS)
  const [appliedControls, setAppliedControls] = useState<SceneControls>(DEFAULT_CONTROLS)
  const { addSnapshot, clearSnapshots } = useDroneCaptures()
  const mockClientWaypoints: WaypointPosition[] | undefined = undefined
  // Example override for future client-driven paths:
  // const mockClientWaypoints: WaypointPosition[] = [
  //   { x: -40, y: 12, z: -40 },
  //   { x: 40, y: 12, z: -40 },
  //   { x: 40, y: 12, z: 40 },
  //   { x: -40, y: 12, z: 40 },
  // ]

  useEffect(() => {
    clearSnapshots()
  }, [appliedControls, clearSnapshots])

  function handleSimulationEvent(event: SimulationEvent) {
    if (event.type === 'sensor_capture') {
      addSnapshot(event.snapshot)
    }
  }

  function updateControl<K extends keyof SceneControls>(key: K, value: number) {
    setDraftControls((current) => ({ ...current, [key]: value }))
  }

  return (
    <div className="app-shell">
      <SimulationHost
        controls={appliedControls}
        quadcopterWaypoints={mockClientWaypoints}
        onEvent={handleSimulationEvent}
      />

      <aside className="control-panel">
        <h1>World Passes</h1>

        <section>
          <h2>Roads</h2>
          <RangeControl label="Width" value={draftControls.roadWidthM} min={1} max={20} step={0.5} unit="m" onChange={(v) => updateControl('roadWidthM', v)} />
          <RangeControl label="Lift" value={draftControls.roadLiftM} min={0} max={5} step={0.25} unit="m" onChange={(v) => updateControl('roadLiftM', v)} />
          <RangeControl label="Depth" value={draftControls.roadDepthM} min={0.5} max={8} step={0.25} unit="m" onChange={(v) => updateControl('roadDepthM', v)} />
          <RangeControl label="Inset" value={draftControls.roadInsetM} min={0} max={8} step={0.25} unit="m" onChange={(v) => updateControl('roadInsetM', v)} />
        </section>

        <section>
          <h2>Buildings</h2>
          <RangeControl label="Seed" value={draftControls.seed} min={1} max={100} step={1} unit="" onChange={(v) => updateControl('seed', v)} />
          <RangeControl label="Minimap" value={draftControls.minimapMetersPerPixel} min={2} max={10} step={1} unit="m/px" onChange={(v) => updateControl('minimapMetersPerPixel', v)} />
          <RangeControl label="Grid Step" value={draftControls.buildingStepM} min={5} max={30} step={1} unit="m" onChange={(v) => updateControl('buildingStepM', v)} />
          <RangeControl label="Size" value={draftControls.buildingSizeM} min={10} max={30} step={1} unit="m" onChange={(v) => updateControl('buildingSizeM', v)} />
          <RangeControl label="Min Height" value={draftControls.buildingMinHeightM} min={10} max={80} step={1} unit="m" onChange={(v) => updateControl('buildingMinHeightM', v)} />
          <RangeControl label="Max Height" value={draftControls.buildingMaxHeightM} min={20} max={120} step={1} unit="m" onChange={(v) => updateControl('buildingMaxHeightM', v)} />
          <RangeControl label="Center Gap" value={draftControls.buildingMinCenterDistanceM} min={10} max={60} step={1} unit="m" onChange={(v) => updateControl('buildingMinCenterDistanceM', v)} />
          <RangeControl label="Road Clear" value={draftControls.buildingRoadClearanceM} min={0} max={40} step={1} unit="m" onChange={(v) => updateControl('buildingRoadClearanceM', v)} />
        </section>

        <button
          type="button"
          className="apply-button"
          onClick={() => setAppliedControls(draftControls)}
        >
          Apply
        </button>
      </aside>

      <DroneGallery />
    </div>
  )
}

interface RangeControlProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit: string
  onChange: (value: number) => void
}

function RangeControl({ label, value, min, max, step, unit, onChange }: RangeControlProps) {
  return (
    <label className="range-control">
      <span>{label}</span>
      <strong>{unit ? `${value.toFixed(step < 1 ? 1 : 0)} ${unit}` : value.toFixed(0)}</strong>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
