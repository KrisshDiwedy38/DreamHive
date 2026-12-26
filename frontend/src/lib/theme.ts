import type { Theme } from '../api/types'

const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const device = window.matchMedia('(prefers-color-scheme: dark)')
let current: Theme = 'device'

const wantsDark = () => current === 'dark' || (current === 'device' && device.matches)

function setColours() {
  if (wantsDark()) document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
}

/** Fades the whole page at once, where the browser can. How long it takes is in tokens.css. */
function paint() {
  const isDark = document.documentElement.dataset.theme === 'dark'
  if (isDark === wantsDark()) return
  if (!document.startViewTransition || lessMotion.matches) return setColours()
  // A second quick switch cuts the first fade short. The colours still change, so that's no error.
  document.startViewTransition(setColours).ready.catch(() => {})
}

/** Saved in the browser too, so the script in index.html can use it before the first paint. */
export function applyTheme(theme: Theme) {
  current = theme
  localStorage.setItem('dh-theme', theme)
  paint()
}

device.addEventListener('change', paint)
current = (localStorage.getItem('dh-theme') as Theme | null) ?? 'device'
