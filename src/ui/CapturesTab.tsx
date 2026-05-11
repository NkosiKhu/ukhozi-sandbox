import { useDroneCaptures } from './DroneCaptureContext'

export function CapturesTab() {
  const { snapshots, clearSnapshots } = useDroneCaptures()

  return (
    <div className="captures-tab">
      <div className="captures-tab-header">
        <h2>Drone Captures</h2>
        <button type="button" className="captures-tab-clear" onClick={clearSnapshots}>
          Clear
        </button>
      </div>
      <div className="captures-list">
        {snapshots.length === 0 ? (
          <div className="captures-list-empty">Waiting for snapshots…</div>
        ) : snapshots.map((snapshot) => (
          <figure className="captures-list-card" key={snapshot.id}>
            <img src={snapshot.imageUrl} alt="Drone snapshot" />
            <figcaption>{new Date(snapshot.timestampMs).toLocaleTimeString()}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  )
}
