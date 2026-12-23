import '@fontsource-variable/bricolage-grotesque/opsz.css'
import './index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element in index.html')

function start(container: HTMLElement) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}

// Text waits for its font (preloaded, so usually already there), rupee sign included, so it never
// repaints in a second typeface. A slow or failed download only holds the page this long, and the
// metric-matched fallback in index.css keeps the eventual swap from moving anything.
const FONT_WAIT_MS = 1500
void Promise.race([
  document.fonts.load('1em "Bricolage Grotesque Variable"', 'a₹'),
  new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
]).then(
  () => start(root),
  () => start(root)
)
