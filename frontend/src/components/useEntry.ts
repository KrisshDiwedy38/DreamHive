import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { ApiError } from '../api/error'
import { refresh, useUser } from '../api/queries'
import { DRAFT_PREFIX } from '../api/session'
import type { Entry } from '../api/types'

type Saved = { text: string; version: number }
/** Text that isn't on the server yet, kept in this browser. `version` is the one it was based on. */
type Draft = Saved & { key: string }
export type Conflict = { mine: string; theirs: Saved; draftKey?: string }
export type SaveStatus = 'saved' | 'waiting' | 'saving' | 'failed'

const SAVE_AFTER = 1000
const RETRY_AFTER = 8000

function readDrafts(prefix: string): Draft[] {
  return Object.keys(localStorage).filter((key) => key.startsWith(prefix)).flatMap((key) => {
    try {
      return [{ ...(JSON.parse(localStorage.getItem(key)!) as Saved), key }]
    } catch {
      return []
    }
  })
}

/**
 * One journal entry that saves itself. The rule is that text never disappears:
 * every change is kept in the browser until the server has it, and when the entry
 * was changed somewhere else, the person picks what stays.
 */
export function useEntry(date: string) {
  const { username } = useUser()
  const prefix = `${DRAFT_PREFIX}${username}:${date}:`
  // Each open editor has its own draft, so two tabs can't overwrite each other's.
  const [draftKey] = useState(() => prefix + Math.random().toString(36).slice(2))

  const [text, setText] = useState<string | null>(null)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [error, setError] = useState<unknown>(null)

  // The save runs later than the render that started it, so it reads these instead of state.
  const now = useRef({ text: '', saved: { text: '', version: 0 } as Saved, busy: false, stuck: false, loaded: false })
  const timer = useRef(0)

  const show = useCallback((value: string) => {
    now.current.text = value
    setText(value)
  }, [])

  const save = useCallback(async function save(leaving = false): Promise<void> {
    const state = now.current
    clearTimeout(timer.current)
    if (!state.loaded || state.busy || state.stuck || state.text === state.saved.text) return
    const sending = state.text
    state.busy = true
    setStatus('saving')
    let failed = false
    const accept = (saved: Saved) => {
      state.saved = saved
      for (const draft of readDrafts(prefix)) if (draft.text === saved.text) localStorage.removeItem(draft.key)
    }
    try {
      // `leaving` lets the browser finish this one after the tab is gone.
      const entry = await api.put<Entry>(`/journal/${date}`, { text: sending, version: state.saved.version }, leaving)
      accept({ text: sending, version: entry.version })
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 409) {
        const theirs = problem.data as Saved
        // The same text means an earlier try did arrive and only its answer got lost.
        if (theirs.text === sending) accept({ text: sending, version: theirs.version })
        else {
          state.stuck = true
          setConflict({ mine: state.text, theirs })
        }
      } else {
        failed = true
        setError(problem)
        timer.current = window.setTimeout(() => void save(), RETRY_AFTER)
      }
    }
    state.busy = false
    if (state.stuck) return
    setStatus(failed ? 'failed' : 'saved')
    if (failed) return
    void refresh('journal')
    if (state.text !== state.saved.text) return save()
  }, [date, prefix])

  const change = (value: string) => {
    show(value)
    localStorage.setItem(draftKey, JSON.stringify({ text: value, version: now.current.saved.version }))
    setStatus('waiting')
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), SAVE_AFTER)
  }

  const load = useCallback(async () => {
    const state = now.current
    let entry: Saved = { text: '', version: 0 }
    try {
      entry = await api.get<Entry>(`/journal/${date}`)
    } catch (problem) {
      if (!(problem instanceof ApiError && problem.status === 404)) {
        if (!state.loaded) setError(problem)
        return
      }
    }
    // Something was typed or saved while this was loading.
    if (state.loaded && (state.busy || state.stuck || state.text !== state.saved.text || entry.version <= state.saved.version)) return
    const first = !state.loaded
    state.loaded = true
    state.saved = { text: entry.text, version: entry.version }
    setError(null)
    show(entry.text)
    if (!first) return

    // Writing that never reached the server, from a tab that closed or a login that ran out.
    const drafts = readDrafts(prefix)
    drafts.filter((draft) => draft.text === entry.text).forEach((draft) => localStorage.removeItem(draft.key))
    const left = drafts.find((draft) => draft.text !== entry.text)
    if (!left) return
    if (left.version === entry.version) {
      show(left.text)
      return save()
    }
    state.stuck = true
    setConflict({ mine: left.text, theirs: state.saved, draftKey: left.key })
  }, [date, prefix, save, show])

  useEffect(() => {
    void load()
    const onHide = () => void save(true)
    // Coming back to this tab picks up what another one wrote.
    const onVisible = () => (document.visibilityState === 'visible' ? void load() : void save())
    window.addEventListener('pagehide', onHide)
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
      void save()
    }
  }, [load, save])

  /** The person picked what the entry should say. */
  const settle = (chosen: string) => {
    if (!conflict) return
    now.current.stuck = false
    now.current.saved = conflict.theirs
    if (conflict.draftKey) localStorage.removeItem(conflict.draftKey)
    localStorage.removeItem(draftKey)
    setConflict(null)
    show(chosen)
    if (chosen === conflict.theirs.text) setStatus('saved')
    else {
      change(chosen)
      void save()
    }
  }

  return { text, status, conflict, error, change, settle, load, saveNow: save }
}
