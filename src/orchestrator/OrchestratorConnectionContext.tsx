import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { OrchestratorInboundMessage, OrchestratorOutboundMessage } from './protocol'

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error'

interface LoggedTransportMessage {
  direction: 'inbound' | 'outbound'
  timestampMs: number
  payload: unknown
}

type MessageListener = (message: OrchestratorInboundMessage) => void

interface OrchestratorConnectionContextValue {
  status: ConnectionStatus
  messageLog: LoggedTransportMessage[]
  sendMessage: (payload: OrchestratorOutboundMessage) => void
  subscribe: (listener: MessageListener) => () => void
  clearLog: () => void
}

const OrchestratorConnectionContext = createContext<OrchestratorConnectionContextValue | null>(null)
const DEFAULT_WS_URL = import.meta.env.VITE_ORCHESTRATOR_WS_URL ?? 'ws://127.0.0.1:8000/ws'

export function OrchestratorConnectionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [messageLog, setMessageLog] = useState<LoggedTransportMessage[]>([])
  const socketRef = useRef<WebSocket | null>(null)
  const listenersRef = useRef(new Set<MessageListener>())

  useEffect(() => {
    const socket = new WebSocket(DEFAULT_WS_URL)
    socketRef.current = socket
    setStatus('connecting')

    socket.onopen = () => {
      console.log('[orchestrator] connected', DEFAULT_WS_URL)
      setStatus('connected')
    }

    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as OrchestratorInboundMessage
        setMessageLog((current) => [{
          direction: 'inbound' as const,
          timestampMs: Date.now(),
          payload,
        }, ...current].slice(0, 100))
        for (const listener of listenersRef.current) listener(payload)
      } catch (error) {
        console.error('[orchestrator] failed to parse inbound message', error)
      }
    }

    socket.onerror = () => {
      console.error('[orchestrator] websocket error')
      setStatus('error')
    }

    socket.onclose = () => {
      console.log('[orchestrator] disconnected')
      setStatus('disconnected')
      socketRef.current = null
    }

    return () => {
      socket.close()
      socketRef.current = null
      setStatus('disconnected')
    }
  }, [])

  const value = useMemo<OrchestratorConnectionContextValue>(() => ({
    status,
    messageLog,
    sendMessage(payload) {
      const socket = socketRef.current
      if (!socket || socket.readyState !== WebSocket.OPEN) return
      socket.send(JSON.stringify(payload))
      setMessageLog((current) => [{
        direction: 'outbound' as const,
        timestampMs: Date.now(),
        payload,
      }, ...current].slice(0, 100))
    },
    subscribe(listener) {
      listenersRef.current.add(listener)
      return () => {
        listenersRef.current.delete(listener)
      }
    },
    clearLog() {
      setMessageLog([])
    },
  }), [messageLog, status])

  return (
    <OrchestratorConnectionContext.Provider value={value}>
      {children}
    </OrchestratorConnectionContext.Provider>
  )
}

export function useOrchestratorConnection() {
  const context = useContext(OrchestratorConnectionContext)
  if (!context) throw new Error('useOrchestratorConnection must be used inside OrchestratorConnectionProvider')
  return context
}
