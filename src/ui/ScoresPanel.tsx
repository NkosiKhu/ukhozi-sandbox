import { useState } from 'react'
import { Trophy } from '@phosphor-icons/react'
import { ScoresTab } from './ScoresTab'

export function ScoresPanel() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="scores-panel-shell">
      <button
        type="button"
        className={`scores-toggle${isOpen ? ' scores-toggle-active' : ''}`}
        onClick={() => setIsOpen((v) => !v)}
        aria-label="Toggle scores"
        aria-pressed={isOpen}
        title="Scores"
      >
        <Trophy size={20} weight="regular" />
      </button>
      {isOpen && (
        <aside className="scores-panel">
          <ScoresTab />
        </aside>
      )}
    </div>
  )
}
