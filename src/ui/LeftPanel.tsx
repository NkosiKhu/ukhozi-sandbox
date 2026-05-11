import { useState } from 'react'
import type { ReactNode } from 'react'
import { GearSix, Images, MapTrifold, Robot } from '@phosphor-icons/react'
import { AgentsTab } from './AgentsTab'
import { CapturesTab } from './CapturesTab'
import { DebugTab } from './DebugTab'
import { MinimapOverlay } from './Minimap'
import { useDebugMode } from './useDebugMode'
import type { SceneControls, ViewMode } from '../scene'

type Pane = 'agents' | 'captures' | 'debug'

interface LeftPanelProps {
  viewMode: ViewMode
  onView: (mode: ViewMode) => void
  draftControls: SceneControls
  appliedControls: SceneControls
  updateControl: <K extends keyof SceneControls>(key: K, value: number) => void
  onApply: () => void
}

export function LeftPanel({ viewMode, onView, draftControls, appliedControls, updateControl, onApply }: LeftPanelProps) {
  const debugEnabled = useDebugMode()
  const [activePane, setActivePane] = useState<Pane>('agents')
  const [minimapOpen, setMinimapOpen] = useState(false)
  const effectivePane: Pane = activePane === 'debug' && !debugEnabled ? 'agents' : activePane

  let body: ReactNode
  if (effectivePane === 'agents') body = <AgentsTab viewMode={viewMode} onView={onView} />
  else if (effectivePane === 'captures') body = <CapturesTab />
  else body = <DebugTab draftControls={draftControls} appliedControls={appliedControls} updateControl={updateControl} onApply={onApply} />

  return (
    <>
      <aside className="left-panel">
        <div className="left-panel-body">{body}</div>
        <nav className="left-panel-rail" aria-label="Panel navigation">
          <RailButton label="Agents" isActive={effectivePane === 'agents'} onClick={() => setActivePane('agents')}>
            <Robot size={20} weight="regular" />
          </RailButton>
          <RailButton label="Captures" isActive={effectivePane === 'captures'} onClick={() => setActivePane('captures')}>
            <Images size={20} weight="regular" />
          </RailButton>
          <RailButton label="Minimap" isActive={minimapOpen} onClick={() => setMinimapOpen((v) => !v)}>
            <MapTrifold size={20} weight="regular" />
          </RailButton>
          {debugEnabled && (
            <RailButton label="Debug" isActive={effectivePane === 'debug'} onClick={() => setActivePane('debug')}>
              <GearSix size={20} weight="regular" />
            </RailButton>
          )}
        </nav>
      </aside>
      <MinimapOverlay isOpen={minimapOpen} onClose={() => setMinimapOpen(false)} />
    </>
  )
}

interface RailButtonProps {
  label: string
  isActive: boolean
  onClick: () => void
  children: ReactNode
}

function RailButton({ label, isActive, onClick, children }: RailButtonProps) {
  return (
    <button
      type="button"
      className={`left-panel-rail-button${isActive ? ' left-panel-rail-button-active' : ''}`}
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={isActive}
    >
      {children}
    </button>
  )
}

