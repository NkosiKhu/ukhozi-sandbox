import { useEffect, useMemo, useRef } from 'react'
import { createSimulationBridge, type SimulationBridge } from '../bridge/simulationBridge'
import { initScene, type SceneControls } from '../scene'
import { createSimulationEventEmitter, type SimulationEvent } from '../simulation/events'
import type { WaypointPosition } from '../simulation/types'

interface SimulationHostProps {
  controls: SceneControls
  quadcopterWaypoints?: WaypointPosition[]
  onBridgeReady?: (bridge: SimulationBridge) => void
  onEvent?: (event: SimulationEvent) => void
}

export function SimulationHost({ controls, quadcopterWaypoints, onBridgeReady, onEvent }: SimulationHostProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const eventEmitter = useMemo(() => createSimulationEventEmitter(), [])
  const bridge = useMemo(() => createSimulationBridge(eventEmitter), [eventEmitter])

  useEffect(() => {
    onBridgeReady?.(bridge)
    return () => {
      bridge.dispose()
    }
  }, [bridge, onBridgeReady])

  useEffect(() => eventEmitter.subscribe((event) => {
    onEvent?.(event)
  }), [eventEmitter, onEvent])

  useEffect(() => {
    if (!canvasRef.current) return
    return initScene(canvasRef.current, controls, {
      eventEmitter,
      onCommandSinkReady: (sink) => bridge.setCommandSink(sink),
      quadcopterWaypoints,
    })
  }, [bridge, controls, eventEmitter, quadcopterWaypoints])

  return <canvas ref={canvasRef} className="scene-canvas" />
}
