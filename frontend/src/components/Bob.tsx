import { useEffect, useState } from 'react'
import s from '../styles/ui.module.css'

export type Pose =
  | 'boxed' | 'building' | 'face' | 'icon' | 'party' | 'peeking' | 'proud' | 'puzzled'
  | 'searching' | 'sleeping' | 'tangled' | 'walking' | 'waving' | 'writing'

// Each drawing is about 30 KB, so they only load when needed.
const files = import.meta.glob<string>('../assets/bob/*.svg', { query: '?raw', import: 'default' })
const loaded = new Map<Pose, string>()

export async function loadBob(pose: Pose): Promise<string> {
  const svg = loaded.get(pose) ?? (await files[`../assets/bob/${pose}.svg`]())
  loaded.set(pose, svg)
  return svg
}

/** Decoration only. The words next to him carry the message. Never more than one per screen. */
export function Bob({ pose, height = 180 }: { pose: Pose; height?: number }) {
  const [svg, setSvg] = useState(loaded.get(pose) ?? '')
  useEffect(() => {
    let current = true
    loadBob(pose).then((drawing) => current && setSvg(drawing), () => {})
    return () => void (current = false)
  }, [pose])
  // The drawings are our own files, inlined so his lines and red parts follow the theme.
  return (
    <span
      className={s.bob}
      style={{ height, aspectRatio: '380 / 296' }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
