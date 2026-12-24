import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import './index.css'
import App from './App.tsx'
import ServerWakeGate from './components/ServerWakeGate.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ServerWakeGate healthUrl={`${import.meta.env.VITE_API_URL ?? '/api'}/health`} expectedWakeSeconds={120}>
      <App />
    </ServerWakeGate>
  </StrictMode>,
)
