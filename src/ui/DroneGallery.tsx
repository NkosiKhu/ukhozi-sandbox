import { useDroneCaptures } from './DroneCaptureContext'

export function DroneGallery() {
  const { snapshots, clearSnapshots } = useDroneCaptures()

  return (
    <section className="drone-gallery">
      <div className="drone-gallery-header">
        <h2>Drone Captures</h2>
        <button type="button" className="drone-gallery-clear" onClick={clearSnapshots}>
          Clear
        </button>
      </div>
      <div className="drone-gallery-strip">
        {snapshots.length === 0 ? (
          <div className="drone-gallery-empty">Waiting for snapshots...</div>
        ) : snapshots.map((snapshot) => (
          <figure className="drone-gallery-card" key={snapshot.id}>
            <img src={snapshot.imageUrl} alt="Drone snapshot" />
            <figcaption>{new Date(snapshot.timestampMs).toLocaleTimeString()}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  )
}
