import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Client from './Client.jsx'
import { shareCode } from './share.js'

// A client link (#c=…) opens the client's page; anything else opens ScopeLock.
const code = shareCode()
// Opening a client link in a tab that already shows ScopeLock changes only the #, which does not reload the page.
addEventListener('hashchange', () => { if (shareCode() !== code) location.reload() })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {code ? <Client code={code} /> : <App />}
  </StrictMode>,
)
