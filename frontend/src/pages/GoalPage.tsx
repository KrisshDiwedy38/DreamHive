import { useMutation } from '@tanstack/react-query'
import { Calendar, SquareKanban } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { isPublic, useGet, useMe, useTickMilestone } from '../api/queries'
import type { Activity, BoardRow, CalendarEvent, Goal, GoalPage as GoalData, Milestone, PublicTodo, Reward, Todo } from '../api/types'
import { milestoneCells } from '../components/goalCells'
import { goalChanged, GoalDialog, MilestoneDialog } from '../components/GoalDialog'
import { GoalCells, hexPoints, HexGrid } from '../components/Hex'
import { Page } from '../components/Page'
import { TodoRow } from '../components/TodoRow'
import { Avatar, Checkbox, Confirm, isMissing, Menu, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { clockTime, doneDay, dueLabel, longDate, plural, shortDate } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import { celebrate, showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './Goals.module.css'
import { NotFoundPage } from './NotFound'

/** Your own goal, or someone else's public one. Visitors can open those too. */
export function GoalPage() {
  const id = Number(useParams().id)
  const me = useMe()
  const phone = useIsPhone()
  const query = useGet<GoalData>(['goal', id], `/goals/${id}`)
  const [open, setOpen] = useState<'edit' | 'delete' | 'milestone' | null>(null)
  const navigate = useNavigate()
  const finish = useMutation({
    mutationFn: (done: boolean) => api.patch<Goal & Reward>(`/goals/${id}`, { done }),
    onSuccess: (goal) => {
      void goalChanged()
      celebrate(goal, goal)
    },
    onError: showError,
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/goals/${id}`),
    onSuccess: () => {
      navigate('/goals')
      void goalChanged()
    },
    onError: showError,
  })

  if (isMissing(query.error)) return <NotFoundPage />
  const wait = waiting(query)
  if (wait) return <Page title="Goal" heading={null} back={{ to: '/goals', label: 'Goals' }}>{wait}</Page>

  const goal = query.data!
  const mine = goal.owner.username === me?.username
  const back = mine ? { to: '/goals', label: 'Goals' } : { to: `/${goal.owner.username}`, label: goal.owner.display_name }
  const due = goal.due_date && `Due ${longDate(goal.due_date)}.`
  const why = goal.why && (/[.!?]$/.test(goal.why) ? goal.why : `${goal.why}.`)
  const menu = mine && (
    <Menu
      label="More for this goal" outlined={!phone}
      items={[
        ...(phone ? [{ label: 'Edit goal', onClick: () => setOpen('edit') }] : []),
        ...(goal.total_count === 0 ? [{ label: goal.done ? 'Open it again' : 'Mark finished', onClick: () => finish.mutate(!goal.done) }] : []),
        { label: 'Delete goal', onClick: () => setOpen('delete') },
      ]}
    />
  )
  return (
    <Page
      title={goal.title} back={back} backActions={menu} sub={[why, due].filter(Boolean).join(' ') || undefined}
      actions={mine
        ? <><VisTag isPublic={isPublic(goal.visibility, me!, 'goals')} /><button className={cx(ui.btn, ui.white)} onClick={() => setOpen('edit')}>Edit goal</button>{menu}</>
        : <Link to={`/${goal.owner.username}`} className={ui.row}><Avatar person={goal.owner} />{goal.owner.display_name}</Link>}
    >
      {phone && mine && <div className={s.top}><VisTag isPublic={isPublic(goal.visibility, me!, 'goals')} /></div>}
      <div className={s.grid}>
        <section className={cx(ui.panel, s.comb)} aria-label="Progress">
          {goal.milestones.length > 12
            ? <GoalCells goal={goal} r={24} perRow={6} />
            : <HexGrid cells={milestoneCells(goal, mine)} columns={goal.milestones.length > 6 ? 3 : 2} r={71} font={16} label={`${goal.done_count} of ${goal.total_count} milestones done`} />}
          {mine && goal.total_count === 0 && <button className={ui.link} onClick={() => setOpen('milestone')}>Add a first milestone</button>}
        </section>
        <section className={s.milestones}>
          <div className={cx(ui.head, s.pad)}>
            <h2>Milestones</h2>
            {mine && <button className={ui.link} onClick={() => setOpen('milestone')}>Add milestone</button>}
          </div>
          <ul>{goal.milestones.map((m) => <MilestoneRow key={m.id} milestone={m} goal={goal} mine={mine} />)}</ul>
          {!goal.milestones.length && <p className={cx(ui.sub, s.pad)}>None yet.</p>}
        </section>
      </div>
      <div className={s.grid} style={{ marginTop: 40 }}>
        <WeeklyGraph goalId={id} />
        <Linked goal={goal} mine={mine} today={me?.today} />
      </div>
      {open === 'edit' && <GoalDialog goal={goal} onClose={() => setOpen(null)} />}
      {open === 'milestone' && <MilestoneDialog goalId={id} onClose={() => setOpen(null)} />}
      {open === 'delete' && (
        <Confirm
          title="Delete this goal?" text="Its milestones go too. To-dos, boards and events stay, without the goal."
          action="Delete goal" busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setOpen(null)}
        />
      )}
    </Page>
  )
}

function MilestoneRow({ milestone, goal, mine }: { milestone: Milestone; goal: Goal; mine: boolean }) {
  const tick = useTickMilestone()
  const me = useMe()
  const [editing, setEditing] = useState(false)
  const isNext = milestone.id === goal.next_milestone?.id
  const when = milestone.done
    ? milestone.done_at && `Done ${shortDate(doneDay(milestone.done_at, me?.time_zone))}`
    : milestone.due_date && `Due ${shortDate(milestone.due_date)}`
  const title = isNext && mine ? <b>{milestone.title}</b> : milestone.title
  return (
    <li className={cx(ui.line, milestone.done && ui.done)}>
      <Checkbox
        checked={milestone.done} label={milestone.title}
        onChange={mine ? (done) => tick.mutate({ id: milestone.id, done }) : undefined}
      />
      {mine
        ? <button className={cx(ui.lineText, s.text)} onClick={() => setEditing(true)}>{title}</button>
        : <span className={ui.lineText}>{title}</span>}
      <span className={ui.soft}>{when}</span>
      {editing && <MilestoneDialog goalId={goal.id} milestone={milestone} onClose={() => setEditing(false)} />}
    </li>
  )
}

const TALLEST = 12

/** Finished to-dos and cards, one cell each, for the last 8 weeks. */
function WeeklyGraph({ goalId }: { goalId: number }) {
  const query = useGet<Activity>(['activity', goalId], `/goals/${goalId}/activity`)
  const phone = useIsPhone()
  if (!query.data) return <section>{waiting(query)}</section>
  const { weeks, total } = query.data
  const most = Math.max(...weeks.map((week) => week.count))
  // Very busy weeks would make it endlessly tall, so then a cell stands for a few things.
  const each = Math.ceil(most / TALLEST)
  const cells = (count: number) => (each > 1 ? Math.ceil(count / each) : count)
  // Phones get fewer pixels per week, so the text stays readable.
  const size = phone
    ? { width: 350, left: 16, week: 43, r: 13, shift: 7, up: 21, font: 12 }
    : { width: 640, left: 40, week: 79, r: 17, shift: 9, up: 27, font: 13 }
  const bottom = size.up * (Math.max(3, cells(most)) + 1)
  return (
    <section>
      <div className={s.pad}>
        <h2>Things done each week</h2>
        <p className={ui.soft} style={{ margin: '4px 0 16px' }}>
          To-dos and cards linked to this goal, {total} so far{each > 1 && `. One cell is ${each} things`}
        </p>
        {total === 0 ? <p className={ui.sub}>Finish something linked to this goal and it shows up here.</p> : (
          <svg viewBox={`0 0 ${size.width} ${bottom + 46}`} width="100%" role="img" aria-label={weeks.map((w) => `Week of ${shortDate(w.week)}: ${w.count}`).join(', ')}>
            {weeks.map(({ week, count }, index) => {
              const left = size.left + index * size.week
              const tall = cells(count)
              const x = (level: number) => left + (level % 2) * size.shift
              return (
                <g key={week} textAnchor="middle" fontSize={size.font}>
                  {Array.from({ length: tall }, (_, level) => (
                    <polygon key={level} points={hexPoints(x(level), bottom - level * size.up, size.r)} fill="var(--c3)" />
                  ))}
                  <text x={left + 4} y={bottom + 40} fontWeight={500} fill="var(--soft)">{/* On phones every other date, so they don't run together. */ (!phone || index % 2 === 1) && shortDate(week)}</text>
                  <text x={tall ? x(tall - 1) : left + 4} y={tall ? bottom - size.r - 7 - (tall - 1) * size.up : bottom + 12} fontWeight={600} fill="var(--ink)">{count}</text>
                </g>
              )
            })}
          </svg>
        )}
      </div>
    </section>
  )
}

function Linked({ goal, mine, today }: { goal: GoalData; mine: boolean; today?: string }) {
  const boards = useGet<BoardRow[]>(['boards'], '/boards', mine && goal.boards.length > 0).data
  const empty = !goal.todos.length && !goal.boards.length && !goal.events.length
  if (!mine && empty) return null
  const when = (event: CalendarEvent) => {
    const day = today ? dueLabel(event.first_day, today) : shortDate(event.first_day)
    return event.all_day || !today ? day : `${day}, ${clockTime(event.start_at!)}`
  }
  const todoNote = (todo: PublicTodo) =>
    !todo.done && todo.due_date && today ? `To-do, ${dueLabel(todo.due_date, today).replace(/^T|^Y/, (letter) => letter.toLowerCase())}` : 'To-do'
  return (
    <section>
      <div className={s.pad}><h2>Linked to this goal</h2></div>
      <ul className={s.list}>
        {goal.todos.map((todo) => mine
          ? <TodoRow key={todo.id} todo={todo as Todo} note={todoNote(todo)} />
          : <li key={todo.id} className={cx(ui.line, todo.done && ui.done)}><Checkbox checked={todo.done} label={todo.title} /><span className={ui.lineText}>{todo.title}</span><span className={ui.soft}>{todoNote(todo)}</span></li>)}
        {goal.boards.map((board) => {
          const row = boards?.find((one) => one.id === board.id)
          return (
            <li key={`b${board.id}`}>
              <Link to={`/boards/${board.id}`} className={ui.line}><SquareKanban aria-hidden /><span className={ui.lineText}>{board.title}</span><span className={ui.soft}>{row && plural(row.card_count, 'card')}</span></Link>
            </li>
          )
        })}
        {goal.events.map((event) => (
          <li key={`e${event.id}`} className={ui.line}><Calendar aria-hidden /><span className={ui.lineText}>{event.title}</span><span className={ui.soft}>{when(event)}</span></li>
        ))}
      </ul>
      {empty && <p className={cx(ui.sub, s.pad)}>Pick this goal when you add a to-do, a board or an event.</p>}
    </section>
  )
}
