import { Broadcast, Camera } from '@phosphor-icons/react'
import { useAgentRegistry } from './AgentRegistryContext'
import type { ViewMode } from '../scene'
import type { AgentEntry } from './AgentRegistryContext'

const MODALITY_LABEL: Record<AgentEntry['modality'], string> = {
  quadcopter: 'Quadcopter',
  fixed_wing: 'Fixed-wing',
  agv: 'AGV',
}

interface AgentsTabProps {
  viewMode: ViewMode
  onView: (mode: ViewMode) => void
}

export function AgentsTab({ viewMode, onView }: AgentsTabProps) {
  const { agents } = useAgentRegistry()

  if (agents.length === 0) {
    return (
      <div className="agents-tab">
        <div className="agents-tab-header">
          <h2>Agents</h2>
        </div>
        <div className="agents-list-empty">No agents yet.</div>
      </div>
    )
  }

  return (
    <div className="agents-tab">
      <div className="agents-tab-header">
        <h2>Agents</h2>
      </div>
      <ul className="agents-list">
        {agents.map((agent) => {
          const isFollowed =
            (viewMode.kind === 'orbit-follow' && viewMode.agentId === agent.agentId) ||
            (viewMode.kind === 'sensor-pov' && viewMode.agentId === agent.agentId)
          const activeSensorId = viewMode.kind === 'sensor-pov' ? viewMode.sensorId : null
          return (
            <li key={agent.agentId}>
              <div
                className={`agent-card${isFollowed ? ' agent-card-active' : ''}`}
                onClick={() => onView({ kind: 'orbit-follow', agentId: agent.agentId })}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onView({ kind: 'orbit-follow', agentId: agent.agentId })
                  }
                }}
              >
                <div className="agent-card-head">
                  <span className="agent-card-id">{agent.agentId}</span>
                  <span className="agent-card-modality">{MODALITY_LABEL[agent.modality]}</span>
                </div>
                {agent.sensors.length > 0 && (
                  <div className="agent-card-sensors">
                    {agent.sensors.map((sensor) => {
                      const isActive = sensor.sensorId === activeSensorId
                      const isCamera = sensor.type === 'camera'
                      return (
                        <button
                          key={sensor.sensorId}
                          type="button"
                          className={`sensor-icon-button${isActive ? ' sensor-icon-button-active' : ''}`}
                          title={isCamera ? `Camera: ${sensor.sensorId}` : `LiDAR: ${sensor.sensorId}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            if (isCamera) {
                              onView({ kind: 'sensor-pov', agentId: agent.agentId, sensorId: sensor.sensorId })
                            } else {
                              onView({ kind: 'orbit-follow', agentId: agent.agentId })
                            }
                          }}
                        >
                          {isCamera ? <Camera size={18} weight="regular" /> : <Broadcast size={18} weight="regular" />}
                        </button>
                      )
                    })}
                  </div>
                )}
                {isFollowed && (
                  <button
                    type="button"
                    className="agent-card-exit"
                    onClick={(event) => {
                      event.stopPropagation()
                      onView({ kind: 'free' })
                    }}
                  >
                    Exit
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

