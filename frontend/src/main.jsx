import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are served from this site, so the first paint does not wait on another server.
import '@fontsource/archivo-black/400.css'
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '@fontsource/instrument-sans/600.css'
import '@fontsource/instrument-sans/700.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/caveat/600.css'
import './index.css'
import { Site } from './Site.jsx'
import Client from './Client.jsx'
import { shareCode } from './share.js'

// A client link (#c=…) opens the client's page; anything else opens ScopeLock.
const code = shareCode()
// Opening a client link in a tab that already shows ScopeLock changes only the #, which does not reload the page.
addEventListener('hashchange', () => { if (shareCode() !== code) location.reload() })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {code ? <Client code={code} /> : <Site />}
  </StrictMode>,
)
