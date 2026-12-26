import { useState } from 'react'
import { useTodos, useUser } from '../api/queries'
import type { Todo } from '../api/types'
import { Page } from '../components/Page'
import { TodoRow, useAddTodo } from '../components/TodoRow'
import { Empty, FormError, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { dueLabel } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import s from './Todo.module.css'

type List = 'all' | 'none' | number

export function TodoPage() {
  const me = useUser()
  const phone = useIsPhone()
  const query = useTodos()
  const [list, setList] = useState<List>('all')
  const todos = query.data ?? []
  const inList = (one: List) => todos.filter((todo) => one === 'all' || (one === 'none' ? todo.goal === null : todo.goal === one))
  const shown = inList(list)
  const goals = new Map(todos.filter((todo) => todo.goal).map((todo) => [todo.goal!, todo.goal_title!]))
  const lists: [List, string][] = [['all', 'Everything'], ...goals, ['none', 'No goal']]
  const tag = <VisTag isPublic={me.privacy.todos === 'public'} />

  const body = waiting(query) ?? (shown.length
    ? <Sections todos={shown} today={me.today} />
    : <Empty pose="boxed" title="Nothing to do" text="Add something small and tick it off." />)
  return (
    <Page title="To-do" phoneBack={{ to: '/dashboard', label: 'Today' }} actions={tag} phoneActions={tag}>
      <QuickAdd goal={typeof list === 'number' ? list : null} />
      {phone ? body : (
        <div className={ui.two}>
          <div>{body}</div>
          <aside>
            <h2>Lists</h2>
            <div className={s.lists}>
              {lists.map(([key, title]) => (
                <button key={key} aria-pressed={list === key} className={cx(list === key && s.on)} onClick={() => setList(key)}>
                  <span>{title}</span><span className={s.count}>{inList(key).length}</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}
    </Page>
  )
}

function QuickAdd({ goal }: { goal: number | null }) {
  const phone = useIsPhone()
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const add = useAddTodo(() => {
    setTitle('')
    setDue('')
  })
  return (
    <>
      <form
        className={s.add}
        onSubmit={(event) => {
          event.preventDefault()
          if (!add.isPending) add.mutate({ title, due_date: due || null, goal })
        }}
      >
        <input className={cx(ui.input, s.title)} value={title} maxLength={200} required placeholder="Add a to-do" aria-label="Add a to-do" onChange={(e) => setTitle(e.target.value)} />
        {!phone && <input className={cx(ui.input, s.due)} type="date" value={due} aria-label="Due date" onChange={(e) => setDue(e.target.value)} />}
        <button className={cx(ui.btn, ui.tall)} disabled={add.isPending}>Add</button>
      </form>
      <div style={{ padding: phone ? '0 20px' : 0 }}><FormError error={add.error} /></div>
    </>
  )
}

/** Things finished today stay under Today until midnight. */
function Sections({ todos, today }: { todos: Todo[]; today: string }) {
  const phone = useIsPhone()
  const groups = [
    { title: 'Today', rows: todos.filter((todo) => todo.section === 'today' || todo.section === 'done') },
    { title: 'Coming up', rows: todos.filter((todo) => todo.section === 'coming_up').sort((a, b) => a.due_date!.localeCompare(b.due_date!)) },
    { title: 'No date', rows: todos.filter((todo) => todo.section === 'no_date') },
  ]
  const note = (todo: Todo) => {
    if (todo.section === 'coming_up') return dueLabel(todo.due_date!, today)
    if (todo.section === 'today' && todo.due_date! < today) return `From ${dueLabel(todo.due_date!, today).replace('Yesterday', 'yesterday')}`
    return phone ? null : todo.goal_title
  }
  return (
    <div className={phone ? undefined : ui.stack}>
      {groups.filter(({ rows }) => rows.length).map(({ title, rows }) => (
        <section key={title}>
          <h2 className={s.section}>{title}</h2>
          <ul>{rows.map((todo) => <TodoRow key={todo.id} todo={todo} note={note(todo)} />)}</ul>
        </section>
      ))}
    </div>
  )
}
