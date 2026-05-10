import { useEffect, useMemo, useRef } from 'react'
import { createSimulationBridge, type SimulationBridge } from '../bridge/simulationBridge'
import { useOrchestratorConnection } from '../orchestrator/OrchestratorConnectionContext'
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
  const orchestrator = useOrchestratorConnection()

  useEffect(() => {
    onBridgeReady?.(bridge)
    const unsubscribeTransport = orchestrator.subscribe((message) => {
      bridge.handleInboundMessage(message)
    })
    const unsubscribeEvents = eventEmitter.subscribe((event) => {
      orchestrator.sendMessage(bridge.mapSimulationEvent(event))
    })
    return () => {
      unsubscribeTransport()
      unsubscribeEvents()
      bridge.dispose()
    }
  }, [bridge, eventEmitter, onBridgeReady, orchestrator])

  useEffect(() => eventEmitter.subscribe((event) => {
    onEvent?.(event)
  }), [eventEmitter, onEvent])

  useEffect(() => {
    if (!canvasRef.current || orchestrator.status !== 'connected') return
    return initScene(canvasRef.current, controls, {
      eventEmitter,
      onCommandSinkReady: (sink) => bridge.setCommandSink(sink),
    })
  }, [bridge, controls, eventEmitter, orchestrator.status])

  return <canvas ref={canvasRef} className="scene-canvas" />
}
