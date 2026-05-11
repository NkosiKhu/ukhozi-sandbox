import { useEffect } from 'react'
import { X } from '@phosphor-icons/react'

interface MinimapOverlayProps {
  isOpen: boolean
  onClose: () => void
}

export function MinimapOverlay({ isOpen, onClose }: MinimapOverlayProps) {
  useEffect(() => {
    if (!isOpen) return
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="minimap-overlay" role="dialog" aria-label="Minimap">
      <div className="minimap-overlay-backdrop" onClick={onClose} />
      <div className="minimap-overlay-card">
        <header className="minimap-overlay-header">
          <h2>Minimap</h2>
          <button type="button" className="minimap-overlay-close" onClick={onClose} aria-label="Close minimap">
            <X size={16} weight="regular" />
          </button>
        </header>
        <div className="minimap-overlay-body">
          <img src="/demo-minimap.svg" alt="Network connectivity minimap" />
        </div>
      </div>
    </div>
  )
}
