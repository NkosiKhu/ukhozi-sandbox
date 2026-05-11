import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { SensorManifest } from '../sensors/types'

export interface AgentEntry {
  agentId: string
  modality: 'quadcopter' | 'fixed_wing' | 'agv'
  sensors: SensorManifest[]
  spawnedAtWorldTimeMs: number
}

interface AgentRegistryContextValue {
  agents: AgentEntry[]
  registerAgent: (entry: AgentEntry) => void
  clearAgents: () => void
}

const AgentRegistryContext = createContext<AgentRegistryContextValue | null>(null)

export function AgentRegistryProvider({ children }: { children: ReactNode }) {
  const [agents, setAgents] = useState<AgentEntry[]>([])

  const registerAgent = useCallback((entry: AgentEntry) => {
    setAgents((current) => {
      if (current.some((a) => a.agentId === entry.agentId)) return current
      return [...current, entry]
    })
  }, [])

  const clearAgents = useCallback(() => {
    setAgents([])
  }, [])

  const value = useMemo<AgentRegistryContextValue>(() => ({
    agents,
    registerAgent,
    clearAgents,
  }), [agents, registerAgent, clearAgents])

  return (
    <AgentRegistryContext.Provider value={value}>
      {children}
    </AgentRegistryContext.Provider>
  )
}

export function useAgentRegistry(): AgentRegistryContextValue {
  const context = useContext(AgentRegistryContext)
  if (!context) throw new Error('useAgentRegistry must be used inside AgentRegistryProvider')
  return context
}
