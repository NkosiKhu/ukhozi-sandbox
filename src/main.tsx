import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { DroneCaptureProvider } from './ui/DroneCaptureContext.tsx'

createRoot(document.getElementById('root')!).render(
  <DroneCaptureProvider>
    <App />
  </DroneCaptureProvider>,
)
