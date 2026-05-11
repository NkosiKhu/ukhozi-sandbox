import { useCallback, useEffect, useRef, useState } from 'react'
import { SimulationHost } from './app/SimulationHost'
import { FireLab } from './app/FireLab'
import type { SceneControls, SceneRuntime, ViewMode } from './scene'
import { LeftPanel } from './ui/LeftPanel'
import { ScoresPanel } from './ui/ScoresPanel'
import { ViewModeBadge } from './ui/ViewModeBadge'
import { useDroneCaptures } from './ui/DroneCaptureContext'
import { useAgentRegistry } from './ui/AgentRegistryContext'
import { useScoringFeed } from './ui/ScoringFeedContext'
import { useDemoMode } from './ui/useDemoMode'
import type { SimulationEvent } from './simulation/events'
import type { ScoringSnapshot } from './scoring/types'
import './App.css'

const DEFAULT_CONTROLS: SceneControls = {
  roadWidthM: 10,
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
  if (window.location.pathname === '/fire') {
    return <FireLab />
  }

  return <WorldApp />
}

function WorldApp() {
  const demoMode = useDemoMode()
  const [draftControls, setDraftControls] = useState<SceneControls>(DEFAULT_CONTROLS)
  const [appliedControls, setAppliedControls] = useState<SceneControls>(DEFAULT_CONTROLS)
  const [viewMode, setViewModeState] = useState<ViewMode>({ kind: 'free' })
  const [uiVisible, setUiVisible] = useState<boolean>(!demoMode)
  const { addSnapshot, clearSnapshots } = useDroneCaptures()
  const { registerAgent, clearAgents } = useAgentRegistry()
  const { addEvent: addScoreEvent, setTotalPoints, clearFeed: clearScoringFeed } = useScoringFeed()
  const runtimeRef = useRef<SceneRuntime | null>(null)

  const debugVisibleRef = useRef(!demoMode)

  useEffect(() => {
    if (!demoMode) return
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'd' || event.key === 'D') {
        setUiVisible((v) => !v)
      }
      if (event.key === 'f' || event.key === 'F') {
        debugVisibleRef.current = !debugVisibleRef.current
        runtimeRef.current?.setDebugVisible(debugVisibleRef.current)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [demoMode])

  const handleSimulationEvent = useCallback((event: SimulationEvent) => {
    if (event.type === 'sensor_capture' && event.sensorType === 'camera') {
      addSnapshot(event.payload.snapshot)
      return
    }
    if (event.type === 'agent_spawned') {
      registerAgent({
        agentId: event.agentId,
        modality: event.modality,
        sensors: event.sensors,
        spawnedAtWorldTimeMs: event.worldTimeMs,
      })
      if (event.modality === 'fixed_wing') {
        const mode = { kind: 'orbit-follow' as const, agentId: event.agentId }
        runtimeRef.current?.setViewMode(mode)
        setViewModeState(mode)
      }
    }
  }, [addSnapshot, registerAgent])

  const handleSceneReady = useCallback((runtime: SceneRuntime) => {
    runtimeRef.current = runtime
    if (demoMode) runtime.setDebugVisible(false)
  }, [demoMode])

  const handleScoringSnapshot = useCallback((snapshot: ScoringSnapshot) => {
    if (snapshot.lastEvent) {
      addScoreEvent(snapshot.lastEvent, snapshot.state.totalPoints)
    } else {
      setTotalPoints(snapshot.state.totalPoints)
    }
  }, [addScoreEvent, setTotalPoints])

  const handleView = useCallback((mode: ViewMode) => {
    runtimeRef.current?.setViewMode(mode)
    setViewModeState(mode)
  }, [])

  const updateControl = useCallback(<K extends keyof SceneControls>(key: K, value: number) => {
    setDraftControls((current) => ({ ...current, [key]: value }))
  }, [])

  const onApply = useCallback(() => {
    setAppliedControls(draftControls)
    setViewModeState({ kind: 'free' })
    runtimeRef.current?.setViewMode({ kind: 'free' })
    clearSnapshots()
    clearAgents()
    clearScoringFeed()
  }, [draftControls, clearSnapshots, clearAgents, clearScoringFeed])

  return (
    <div className="app-shell">
      <SimulationHost
        controls={appliedControls}
        onEvent={handleSimulationEvent}
        onSceneReady={handleSceneReady}
        onScoringSnapshot={handleScoringSnapshot}
      />

      {uiVisible && <ScoresPanel />}

      {uiVisible && (
        <LeftPanel
          viewMode={viewMode}
          onView={handleView}
          draftControls={draftControls}
          appliedControls={appliedControls}
          updateControl={updateControl}
          onApply={onApply}
        />
      )}

      {uiVisible && <ViewModeBadge viewMode={viewMode} onExit={() => handleView({ kind: 'free' })} />}
    </div>
  )
}
