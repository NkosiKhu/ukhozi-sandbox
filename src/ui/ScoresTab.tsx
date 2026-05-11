import type { ScoreEvent } from '../scoring/types'
import { useScoringFeed } from './ScoringFeedContext'

const REASON_LABEL: Record<ScoreEvent['reason'], string> = {
  hazard_identified_correct: 'Hazard identified',
  hazard_identified_unknown: 'Unknown hazard identified',
  hazard_identified_wrong_type: 'Wrong type',
  hazard_identified_invalid: 'Invalid report',
  hazard_visited: 'Hazard visited',
  connectivity_interval: 'Connectivity served',
}

export function ScoresTab() {
  const { entries, totalPoints, clearFeed } = useScoringFeed()

  return (
    <div className="scores-tab">
      <div className="scores-total">
        <span className="scores-total-label">Total</span>
        <span className="scores-total-value">{totalPoints}</span>
      </div>
      <div className="scores-tab-header">
        <h2>Events</h2>
        <button type="button" className="scores-clear" onClick={clearFeed}>
          Clear
        </button>
      </div>
      <div className="scores-list">
        {entries.length === 0 ? (
          <div className="scores-list-empty">No scoring events yet.</div>
        ) : entries.map((entry) => (
          <ScoreCard key={entry.id} event={entry.event} receivedAtMs={entry.receivedAtMs} />
        ))}
      </div>
    </div>
  )
}

function ScoreCard({ event, receivedAtMs }: { event: ScoreEvent; receivedAtMs: number }) {
  const isProximity = event.reason.startsWith('hazard_')
  const isThin = event.pointsDelta === 0
  const classes = [
    'score-card',
    isProximity ? 'score-card-proximity' : 'score-card-connectivity',
    isThin ? 'score-card-thin' : 'score-card-scoring',
  ].join(' ')

  const sign = event.pointsDelta > 0 ? '+' : ''
  const subject = event.hazardId ?? event.zoneId ?? event.agentId

  return (
    <div className={classes}>
      <div className="score-card-row">
        <span className="score-card-reason">{REASON_LABEL[event.reason]}</span>
        {!isThin && (
          <span className="score-card-delta">{sign}{event.pointsDelta}</span>
        )}
      </div>
      {!isThin && (
        <div className="score-card-row score-card-meta">
          {subject && <span className="score-card-subject">{subject}</span>}
          <span className="score-card-time">{new Date(receivedAtMs).toLocaleTimeString()}</span>
        </div>
      )}
    </div>
  )
}
