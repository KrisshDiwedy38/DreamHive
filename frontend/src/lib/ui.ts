import type { Goal, Reward } from '../api/types'
import { createStore } from './store'

/** The short message at the bottom of the screen. */
export const toast = createStore<string | null>(null)

let toastTimer = 0
export function showToast(message: string) {
  toast.set(message)
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toast.set(null), 5000)
}

export function showError(error: unknown) {
  showToast(error instanceof Error ? error.message : 'That didn’t work. Try again.')
}

/** The Add sheet on phones, and what it opens on. */
export type AddKind = 'update' | 'todo' | 'event' | 'journal'
export type AddState = { kind: AddKind; milestoneId?: number }
export const addSheet = createStore<AddState | null>(null)

/** Moments to celebrate, shown one after the other. */
export type Win =
  | { kind: 'milestone'; goal: Goal; milestoneId: number; xp: number }
  /** `posted` when it was finished by posting, so we don't ask for a post about it. */
  | { kind: 'goal'; goal: Goal; milestoneId?: number; xp: number; posted?: boolean }
  | { kind: 'level'; level: number }
export const wins = createStore<Win[]>([])

/** Look at what the server gave for a tick and queue the right moments. */
export function celebrate(reward: Reward, goal?: Goal, milestoneId?: number, posted = false) {
  const queue: Win[] = []
  const xp = reward.xp_earned ?? 0
  if (goal && reward.goal_finished) queue.push({ kind: 'goal', goal, milestoneId, xp, posted })
  else if (goal && milestoneId && !posted) queue.push({ kind: 'milestone', goal, milestoneId, xp })
  if (reward.level_up && reward.level) queue.push({ kind: 'level', level: reward.level })
  if (queue.length) wins.set([...wins.get(), ...queue])
}
