import { useEffect, useMemo, useRef } from 'react'
import { createSimulationBridge, type SimulationBridge } from '../bridge/simulationBridge'
import { useOrchestratorConnection } from '../orchestrator/OrchestratorConnectionContext'
import { createScoringEngine } from '../scoring'
import type { ScoreEvent } from '../scoring/types'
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
  const scoring = useMemo(() => createScoringEngine(1), [])
  const orchestrator = useOrchestratorConnection()
  const publishedScoreEventRef = useRef<ScoreEvent | null>(null)

  useEffect(() => {
    onBridgeReady?.(bridge)
    const unsubscribeTransport = orchestrator.subscribe((message) => {
      bridge.handleInboundMessage(message)
      if (message.kind === 'scoring_report') {
        scoring.handleHazardReport(message.report)
      }
    })
    const unsubscribeEvents = eventEmitter.subscribe((event) => {
      orchestrator.sendMessage(bridge.mapSimulationEvent(event))
      if (event.type === 'simulation_ready' && event.worldObjectives) {
        scoring.handleSimulationReady(event.worldObjectives, event.worldTimeMs, event.metersPerUnit ?? 1)
      }
      if (event.type === 'agent_tick') {
        scoring.handleAgentTick(event.snapshot.worldTimeMs, event.snapshot.agents)
      }
    })
    const unsubscribeScoring = scoring.subscribe((snapshot) => {
      if (!snapshot.lastEvent || snapshot.lastEvent === publishedScoreEventRef.current) return
      publishedScoreEventRef.current = snapshot.lastEvent
      console.log('[scoring]', snapshot.lastEvent.reason, snapshot.lastEvent.pointsDelta, {
        totalPoints: snapshot.state.totalPoints,
        hazardId: snapshot.lastEvent.hazardId,
        zoneId: snapshot.lastEvent.zoneId,
        agentId: snapshot.lastEvent.agentId,
      })
      orchestrator.sendMessage({
        kind: 'score_update',
        update: {
          event: snapshot.lastEvent,
          totalPoints: snapshot.state.totalPoints,
        },
      })
    })
    return () => {
      unsubscribeTransport()
      unsubscribeEvents()
      unsubscribeScoring()
      bridge.dispose()
    }
  }, [bridge, eventEmitter, onBridgeReady, orchestrator, scoring])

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
