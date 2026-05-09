import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { DroneSnapshot } from '../sensors/types'

interface DroneCaptureContextValue {
  snapshots: DroneSnapshot[]
  addSnapshot: (snapshot: DroneSnapshot) => void
  clearSnapshots: () => void
}

const DroneCaptureContext = createContext<DroneCaptureContextValue | null>(null)

export function DroneCaptureProvider({ children }: { children: ReactNode }) {
  const [snapshots, setSnapshots] = useState<DroneSnapshot[]>([])
  const addSnapshot = useCallback((snapshot: DroneSnapshot) => {
    setSnapshots((current) => [snapshot, ...current].slice(0, 24))
  }, [])
  const clearSnapshots = useCallback(() => {
    setSnapshots([])
  }, [])

  const value = useMemo<DroneCaptureContextValue>(() => ({
    snapshots,
    addSnapshot,
    clearSnapshots,
  }), [addSnapshot, clearSnapshots, snapshots])

  return (
    <DroneCaptureContext.Provider value={value}>
      {children}
    </DroneCaptureContext.Provider>
  )
}

export function useDroneCaptures(): DroneCaptureContextValue {
  const context = useContext(DroneCaptureContext)
  if (!context) throw new Error('useDroneCaptures must be used inside DroneCaptureProvider')
  return context
}
