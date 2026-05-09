import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

type ConnectionStatus = 'disconnected' | 'mock'

interface LoggedTransportMessage {
  direction: 'inbound' | 'outbound'
  timestampMs: number
  payload: unknown
}

interface OrchestratorConnectionContextValue {
  status: ConnectionStatus
  messageLog: LoggedTransportMessage[]
  logInboundMessage: (payload: unknown) => void
  logOutboundMessage: (payload: unknown) => void
  clearLog: () => void
}

const OrchestratorConnectionContext = createContext<OrchestratorConnectionContextValue | null>(null)

export function OrchestratorConnectionProvider({ children }: { children: ReactNode }) {
  const [messageLog, setMessageLog] = useState<LoggedTransportMessage[]>([])

  const value = useMemo<OrchestratorConnectionContextValue>(() => ({
    status: 'mock',
    messageLog,
    logInboundMessage(payload) {
      setMessageLog((current) => [{ direction: 'inbound' as const, timestampMs: Date.now(), payload }, ...current].slice(0, 100))
    },
    logOutboundMessage(payload) {
      setMessageLog((current) => [{ direction: 'outbound' as const, timestampMs: Date.now(), payload }, ...current].slice(0, 100))
    },
    clearLog() {
      setMessageLog([])
    },
  }), [messageLog])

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
