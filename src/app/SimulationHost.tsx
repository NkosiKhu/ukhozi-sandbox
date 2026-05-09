import { useEffect, useMemo, useRef } from 'react'
import { createSimulationBridge, type SimulationBridge } from '../bridge/simulationBridge'
import { attachMockOrchestrator } from '../orchestrator/MockOrchestrator'
import { initScene, type SceneControls } from '../scene'
import { createSimulationEventEmitter, type SimulationEvent } from '../simulation/events'

interface SimulationHostProps {
  controls: SceneControls
  onBridgeReady?: (bridge: SimulationBridge) => void
  onEvent?: (event: SimulationEvent) => void
}

export function SimulationHost({ controls, onBridgeReady, onEvent }: SimulationHostProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const eventEmitter = useMemo(() => createSimulationEventEmitter(), [])
  const bridge = useMemo(() => createSimulationBridge(eventEmitter), [eventEmitter])

  useEffect(() => {
    onBridgeReady?.(bridge)
    const detachMock = attachMockOrchestrator(eventEmitter, bridge)
    return () => {
      detachMock()
      bridge.dispose()
    }
  }, [bridge, eventEmitter, onBridgeReady])

  useEffect(() => eventEmitter.subscribe((event) => {
    onEvent?.(event)
  }), [eventEmitter, onEvent])

  useEffect(() => {
    if (!canvasRef.current) return
    return initScene(canvasRef.current, controls, {
      eventEmitter,
      onCommandSinkReady: (sink) => bridge.setCommandSink(sink),
    })
  }, [bridge, controls, eventEmitter])

  return <canvas ref={canvasRef} className="scene-canvas" />
}
