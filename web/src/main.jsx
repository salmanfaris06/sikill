import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'

const root = createRoot(document.getElementById('stage'))
const app = <StrictMode><App /></StrictMode>

// The browser resolves the initial fragment before a deferred render can add its target.
if (location.hash) flushSync(() => root.render(app))
else root.render(app)
