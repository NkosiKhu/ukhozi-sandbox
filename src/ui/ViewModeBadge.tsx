import { useEffect } from 'react'
import type { ViewMode } from '../scene'

interface ViewModeBadgeProps {
  viewMode: ViewMode
  onExit: () => void
}

export function ViewModeBadge({ viewMode, onExit }: ViewModeBadgeProps) {
  useEffect(() => {
    if (viewMode.kind === 'free') return
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [viewMode.kind, onExit])

  if (viewMode.kind === 'free') return null

  const label =
    viewMode.kind === 'orbit-follow'
      ? `Following ${viewMode.agentId}`
      : `POV ${viewMode.agentId} · ${viewMode.sensorId}`

  return (
    <div className="view-mode-badge">
      <span>{label}</span>
      <button type="button" onClick={onExit}>Exit</button>
    </div>
  )
}
