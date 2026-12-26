import { useNavigate } from 'react-router'
import { isPublic, useMe } from '../api/queries'
import type { Goal } from '../api/types'
import { cx } from '../lib/cx'
import { capitalize, inWords } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import { addSheet, wins, type Win } from '../lib/ui'
import ui from '../styles/ui.module.css'
import { Bob } from './Bob'
import { milestoneCells } from './goalCells'
import { HexGrid } from './Hex'
import { Dialog } from './ui'
import s from './WinMoment.module.css'

/** Shows one win at a time: a milestone, a whole goal, a new level. */
export function WinMoment() {
  const [win, ...rest] = wins.use()
  const me = useMe()
  const phone = useIsPhone()
  const navigate = useNavigate()
  if (!win || !me) return null

  const close = () => wins.set(rest)
  const milestoneId = win.kind === 'level' ? undefined : win.milestoneId
  const canPost = win.kind !== 'level' && milestoneId !== undefined
    && !(win.kind === 'goal' && win.posted) && isPublic(win.goal.visibility, me, 'goals')
  const post = () => {
    wins.set([])
    if (phone) addSheet.set({ kind: 'update', milestoneId })
    else navigate('/feed', { state: { milestoneId } })
  }
  const { title, text } = words(win)
  const goal = win.kind === 'level' ? null : win.goal

  return (
    <Dialog key={win.kind} title={title} hideTitle onClose={close} className={s.win}>
      {phone && goal && goal.milestones.length > 0 && goal.milestones.length <= 6 && (
        <HexGrid cells={milestoneCells(goal, false)} columns={2} r={75} label={`${goal.done_count} of ${goal.total_count} done`} />
      )}
      {!phone && <Bob pose={win.kind === 'milestone' ? 'proud' : 'party'} height={200} />}
      <p className={s.title} aria-hidden="true">{title}</p>
      <p className={s.text}>{text}</p>
      {phone && <Bob pose={win.kind === 'milestone' ? 'proud' : 'party'} height={goal ? 120 : 200} />}
      <div className={s.buttons}>
        {canPost && <button className={cx(ui.btn, ui.big)} onClick={post}>Post about it</button>}
        <button className={cx(ui.btn, ui.big, canPost && ui.plain)} onClick={close}>{canPost ? 'Not now' : 'Nice'}</button>
      </div>
    </Dialog>
  )
}

function words(win: Win): { title: string; text: string } {
  if (win.kind === 'level') {
    return { title: `You're at level ${win.level}`, text: 'All those small things added up.' }
  }
  const earned = win.xp > 0 ? ` You earned ${win.xp} XP.` : ''
  if (win.kind === 'goal') return { title: 'You finished the goal', text: `${win.goal.title}, all of it.${earned}` }
  return { title: `${capitalize(inWords(win.goal.done_count))} of ${inWords(win.goal.total_count)} done`, text: left(win.goal) + earned }
}

function left(goal: Goal) {
  const open = goal.milestones.filter((milestone) => !milestone.done)
  if (open.length === 1) return `Only "${open[0].title}" is left.`
  return `Next up is "${open[0]?.title}".`
}
