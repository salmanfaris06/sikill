import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, hydrateRoot } from 'react-dom/client'
import App from './App.jsx'

const stage = document.getElementById('stage')
const app = <StrictMode><App /></StrictMode>

// The build writes the page into index.html. The dev server starts with an empty stage.
if (stage.hasChildNodes()) hydrateRoot(stage, app)
else {
  const root = createRoot(stage)
  // The browser resolves the initial fragment before a deferred render can add its target.
  if (location.hash) flushSync(() => root.render(app))
  else root.render(app)
}
