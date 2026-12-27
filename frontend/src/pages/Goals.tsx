import { Plus, SquareKanban } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { isPublic, useGoals, useTickMilestone, useUser } from '../api/queries'
import type { Goal } from '../api/types'
import { milestoneCells } from '../components/goalCells'
import { GoalDialog, MilestoneDialog } from '../components/GoalDialog'
import { GoalCells, HexGrid } from '../components/Hex'
import { Page } from '../components/Page'
import { Empty, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { doneDay, longDate, shortDate } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import { nextLine } from './Dashboard'
import s from './Goals.module.css'

export function GoalsPage() {
  const phone = useIsPhone()
  const [tab, setTab] = useState<'cards' | 'active' | 'finished'>(phone ? 'cards' : 'active')
  const [adding, setAdding] = useState(false)
  const active = useGoals()
  const finished = useGoals('finished')
  const query = tab === 'finished' ? finished : active
  const tabs = [
    ...(phone ? [['cards', 'One by one'] as const, ['active', 'List'] as const] : [['active', 'Active'] as const]),
    ['finished', 'Finished'] as const,
  ]
  return (
    <Page
      title="Goals"
      actions={<button className={ui.btn} onClick={() => setAdding(true)}>Add goal</button>}
      phoneActions={(
        <>
          <button className={ui.icon} aria-label="Add goal" onClick={() => setAdding(true)}><Plus aria-hidden /></button>
          <Link to="/boards" className={ui.icon} aria-label="Boards"><SquareKanban aria-hidden /></Link>
        </>
      )}
    >
      <div className={ui.tabs}>
        {tabs.map(([key, label]) => (
          <button key={key} className={cx(tab === key && ui.on)} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {waiting(query) ?? <List goals={query.data!} tab={tab} anyFinished={!!finished.data?.length} onAdd={() => setAdding(true)} />}
      {!phone && tab === 'active' && !!finished.data?.length && (
        <section style={{ marginTop: 44 }}>
          <h2>Finished</h2>
          {finished.data.slice(0, 3).map((goal) => <GoalRow key={goal.id} goal={goal} />)}
        </section>
      )}
      {adding && <GoalDialog onClose={() => setAdding(false)} />}
    </Page>
  )
}

function List({ goals, tab, anyFinished, onAdd }: {
  goals: Goal[]; tab: string; anyFinished: boolean; onAdd: () => void
}) {
  if (!goals.length) {
    return tab === 'finished'
      ? <Empty pose="walking" title="Nothing finished yet" text="Goals move here when their last milestone is done." />
      : <Empty pose="building" title={anyFinished ? 'Nothing active' : 'No goals yet'} text={anyFinished ? 'What are you building next?' : 'What are you building first?'}><button className={ui.btn} onClick={onAdd}>Add goal</button></Empty>
  }
  if (tab === 'cards') return <Cards goals={goals} />
  return goals.map((goal) => <GoalRow key={goal.id} goal={goal} />)
}

function GoalRow({ goal }: { goal: Goal }) {
  const me = useUser()
  const phone = useIsPhone()
  const next = goal.next_milestone
  const line = goal.completed_at
    ? `Done on ${longDate(doneDay(goal.completed_at, me.time_zone))}`
    : nextLine(goal) + (next?.due_date && !phone ? `, by ${shortDate(next.due_date)}` : '')
  const count = <span className={cx(ui.soft, ui.num, s.count)}>{goal.total_count > 0 && `${goal.done_count} of ${goal.total_count}`}</span>
  const name = <div className={s.name}><b className={ui.clamp}>{goal.title}</b><div className={cx(ui.soft, ui.clamp)}>{line}</div></div>
  if (phone) {
    return (
      <Link to={`/goals/${goal.id}`} className={s.goal}>
        {name}
        <div className={s.phoneCells}><GoalCells goal={goal} r={19} perRow={7} />{count}</div>
      </Link>
    )
  }
  return (
    <Link to={`/goals/${goal.id}`} className={s.goal}>
      {name}
      {!goal.done && <VisTag isPublic={isPublic(goal.visibility, me, 'goals')} />}
      <div className={s.cells}><GoalCells goal={goal} r={goal.done ? 14 : 24} perRow={6} /></div>
      {count}
    </Link>
  )
}

/** One goal per card on phones. Swipe, or use the dots. */
function Cards({ goals }: { goals: Goal[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const cardWidth = () => (ref.current!.firstElementChild as HTMLElement).offsetWidth + 12
  return (
    <>
      <div className={s.cards} ref={ref} onScroll={() => setAt(Math.min(goals.length - 1, Math.round(ref.current!.scrollLeft / cardWidth())))}>
        {goals.map((goal) => <GoalCard key={goal.id} goal={goal} />)}
      </div>
      {goals.length > 1 && (
        <div className={s.dots}>
          {goals.map((goal, index) => (
            <button key={goal.id} aria-label={goal.title} aria-current={index === at || undefined} onClick={() => ref.current!.scrollTo({ left: index * cardWidth(), behavior: 'smooth' })} />
          ))}
        </div>
      )}
    </>
  )
}

function GoalCard({ goal }: { goal: Goal }) {
  const me = useUser()
  const tick = useTickMilestone()
  const [adding, setAdding] = useState(false)
  const next = goal.next_milestone
  const many = goal.milestones.length > 6
  return (
    <article className={s.card}>
      <div className={ui.head}>
        <span className={ui.soft}>{goal.total_count ? `${goal.done_count} of ${goal.total_count} done` : 'No milestones yet'}</span>
        <VisTag isPublic={isPublic(goal.visibility, me, 'goals')} />
      </div>
      <h2><Link to={`/goals/${goal.id}`} className={ui.clamp}>{goal.title}</Link></h2>
      <div className={s.comb}>
        {/* More than six don't fit with words in them, so those get small cells. */}
        {many
          ? <GoalCells goal={goal} r={24} perRow={5} />
          : <HexGrid cells={milestoneCells(goal)} columns={2} r={67} font={16} shiftFirst label={`${goal.done_count} of ${goal.total_count} milestones done`} />}
      </div>
      {next
        ? <button className={cx(ui.btn, ui.big, s.btn)} onClick={() => tick.mutate({ id: next.id, done: true })}><span className={s.long}>Mark "{next.title}" done</span></button>
        : <button className={cx(ui.btn, ui.big, s.btn)} onClick={() => setAdding(true)}>Add a first milestone</button>}
      {adding && <MilestoneDialog goalId={goal.id} onClose={() => setAdding(false)} />}
    </article>
  )
}
