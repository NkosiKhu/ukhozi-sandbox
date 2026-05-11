import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { ScoreEvent } from '../scoring/types'

export interface ScoringFeedEntry {
  id: string
  event: ScoreEvent
  receivedAtMs: number
}

interface ScoringFeedContextValue {
  entries: ScoringFeedEntry[]
  totalPoints: number
  addEvent: (event: ScoreEvent, totalPoints: number) => void
  setTotalPoints: (totalPoints: number) => void
  clearFeed: () => void
}

const ScoringFeedContext = createContext<ScoringFeedContextValue | null>(null)
const MAX_ENTRIES = 100

export function ScoringFeedProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<ScoringFeedEntry[]>([])
  const [totalPoints, setTotalPointsState] = useState(0)

  const addEvent = useCallback((event: ScoreEvent, nextTotalPoints: number) => {
    const entry: ScoringFeedEntry = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      event,
      receivedAtMs: Date.now(),
    }
    setEntries((current) => [entry, ...current].slice(0, MAX_ENTRIES))
    setTotalPointsState(nextTotalPoints)
  }, [])

  const setTotalPoints = useCallback((nextTotalPoints: number) => {
    setTotalPointsState(nextTotalPoints)
  }, [])

  const clearFeed = useCallback(() => {
    setEntries([])
    setTotalPointsState(0)
  }, [])

  const value = useMemo<ScoringFeedContextValue>(() => ({
    entries,
    totalPoints,
    addEvent,
    setTotalPoints,
    clearFeed,
  }), [entries, totalPoints, addEvent, setTotalPoints, clearFeed])

  return (
    <ScoringFeedContext.Provider value={value}>
      {children}
    </ScoringFeedContext.Provider>
  )
}

export function useScoringFeed(): ScoringFeedContextValue {
  const context = useContext(ScoringFeedContext)
  if (!context) throw new Error('useScoringFeed must be used inside ScoringFeedProvider')
  return context
}
