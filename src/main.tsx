import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { OrchestratorConnectionProvider } from './orchestrator/OrchestratorConnectionContext.tsx'
import { DroneCaptureProvider } from './ui/DroneCaptureContext.tsx'
import { AgentRegistryProvider } from './ui/AgentRegistryContext.tsx'
import { ScoringFeedProvider } from './ui/ScoringFeedContext.tsx'

createRoot(document.getElementById('root')!).render(
  <OrchestratorConnectionProvider>
    <AgentRegistryProvider>
      <DroneCaptureProvider>
        <ScoringFeedProvider>
          <App />
        </ScoringFeedProvider>
      </DroneCaptureProvider>
    </AgentRegistryProvider>
  </OrchestratorConnectionProvider>,
)
