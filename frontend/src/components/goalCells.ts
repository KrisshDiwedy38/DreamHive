import type { Goal } from '../api/types'
import type { HexCell } from './Hex'

/** A goal's milestones as big cells. The next one is outlined. */
export function milestoneCells(goal: Goal, showNext = true): HexCell[] {
  if (!goal.milestones.length) return [{ key: 0, label: goal.done ? 'All done' : 'Nothing yet', look: goal.done ? 'done' : 'open' }]
  return goal.milestones.map((milestone) => ({
    key: milestone.id,
    label: milestone.title,
    look: milestone.done ? 'done' : showNext && milestone.id === goal.next_milestone?.id ? 'next' : 'open',
  }))
}
