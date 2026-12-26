import type { Theme } from '../api/types'

const device = window.matchMedia('(prefers-color-scheme: dark)')
let current: Theme = 'device'

function paint() {
  const dark = current === 'dark' || (current === 'device' && device.matches)
  if (dark) document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
}

/** Saved in the browser too, so the script in index.html can use it before the first paint. */
export function applyTheme(theme: Theme) {
  current = theme
  localStorage.setItem('dh-theme', theme)
  paint()
}

device.addEventListener('change', paint)
current = (localStorage.getItem('dh-theme') as Theme | null) ?? 'device'
