import { Check } from 'lucide-react'
import { useState, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../api/client'
import { refresh, useGoals, useTickTodo } from '../api/queries'
import type { Todo } from '../api/types'
import { cx } from '../lib/cx'
import { useIsPhone } from '../lib/hooks'
import { showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './TodoRow.module.css'
import { Checkbox, Dialog, Field, fieldErrors, FormError, SelectField } from './ui'

/** One of your own to-dos. The box ticks it, the words open it. On phones you can swipe it right. */
export function TodoRow({ todo, note, plain }: {
  todo: Pick<Todo, 'id' | 'title' | 'due_date' | 'done' | 'goal'>
  note?: ReactNode
  /** Without the line under it, for the dashboard. */
  plain?: boolean
}) {
  const phone = useIsPhone()
  const tick = useTickTodo()
  const [editing, setEditing] = useState(false)
  const change = (done: boolean) => tick.mutate({ id: todo.id, done })
  const row = (
    <div className={cx(plain ? s.plain : ui.line, todo.done && (plain ? s.done : ui.done))}>
      <Checkbox checked={todo.done} label={todo.title} onChange={change} />
      <button className={cx(ui.lineText, s.text)} onClick={() => setEditing(true)}><span className={ui.clamp}>{todo.title}</span></button>
      {!plain && <span className={ui.soft}>{note}</span>}
    </div>
  )
  return (
    <li>
      {phone && !todo.done ? <Swipe onSwipe={() => change(true)}>{row}</Swipe> : row}
      {editing && <TodoDialog todo={todo} onClose={() => setEditing(false)} />}
    </li>
  )
}

const SWIPE_FAR = 104

function Swipe({ onSwipe, children }: { onSwipe: () => void; children: ReactNode }) {
  const [start, setStart] = useState<number | null>(null)
  const [moved, setMoved] = useState(0)
  const end = () => {
    if (moved >= SWIPE_FAR * 0.75) onSwipe()
    setStart(null)
    setMoved(0)
  }
  return (
    <div
      className={s.swipe}
      onPointerDown={(event: PointerEvent) => setStart(event.clientX)}
      onPointerMove={(event: PointerEvent) => {
        if (start === null) return
        const distance = Math.min(SWIPE_FAR, Math.max(0, event.clientX - start))
        // Hold on to the finger only once it really moves sideways, so taps still work.
        if (distance > 8) event.currentTarget.setPointerCapture(event.pointerId)
        setMoved(distance > 8 ? distance : 0)
      }}
      onPointerUp={end}
      onPointerCancel={() => {
        setStart(null)
        setMoved(0)
      }}
    >
      {moved > 0 && <span className={s.under} aria-hidden="true"><Check /> Done</span>}
      <div className={s.over} style={{ transform: `translateX(${moved}px)`, transition: start === null ? undefined : 'none' }}>
        {children}
      </div>
    </div>
  )
}

export function GoalSelect({ value, onChange, error }: {
  value: number | null; onChange: (goal: number | null) => void; error?: string
}) {
  const goals = useGoals().data ?? []
  return (
    <SelectField label="Goal" value={value ?? ''} error={error} onChange={(e) => onChange(Number(e.target.value) || null)}>
      <option value="">No goal</option>
      {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
    </SelectField>
  )
}

const changed = () => refresh('todos', 'dashboard', 'goal', 'calendar')

function TodoDialog({ todo, onClose }: { todo: Pick<Todo, 'id' | 'title' | 'due_date' | 'goal'>; onClose: () => void }) {
  const save = useMutation({
    mutationFn: (body: TodoInput) => api.patch(`/todos/${todo.id}`, body),
    onSuccess: () => {
      onClose()
      void changed()
    },
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/todos/${todo.id}`),
    onSuccess: () => {
      onClose()
      void changed()
    },
    onError: showError,
  })
  return (
    <Dialog title="Edit to-do" onClose={onClose}>
      <TodoForm start={todo} error={save.error} busy={save.isPending} action="Save" onSubmit={(body) => save.mutate(body)}>
        <button type="button" className={cx(ui.btn, ui.plain)} disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</button>
      </TodoForm>
    </Dialog>
  )
}

type TodoInput = { title: string; due_date: string | null; goal: number | null }

function TodoForm({ start, error, busy, action, onSubmit, children }: {
  start: TodoInput; error: unknown; busy: boolean; action: string
  onSubmit: (body: TodoInput) => void; children?: ReactNode
}) {
  const [form, setForm] = useState<TodoInput>({ title: start.title, due_date: start.due_date, goal: start.goal })
  const errors = fieldErrors(error)
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        onSubmit(form)
      }}
    >
      <Field label="What needs doing?" value={form.title} maxLength={200} required autoFocus error={errors.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <div className={ui.pair}>
        <Field label="Due" type="date" value={form.due_date ?? ''} error={errors.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value || null })} />
        <GoalSelect value={form.goal} error={errors.goal} onChange={(goal) => setForm({ ...form, goal })} />
      </div>
      <FormError error={error} shown={['title', 'due_date', 'goal']} />
      <div className={ui.actions}>
        <button className={cx(ui.btn, ui.big)} disabled={busy}>{action}</button>
        {children}
      </div>
    </form>
  )
}

/** For the Add sheet on phones. */
export function NewTodo({ onDone }: { onDone: () => void }) {
  const add = useAddTodo(onDone)
  return (
    <TodoForm
      start={{ title: '', due_date: null, goal: null }} error={add.error} busy={add.isPending} action="Add to-do"
      onSubmit={(body) => add.mutate(body)}
    />
  )
}

export function useAddTodo(onDone: () => void) {
  return useMutation({
    mutationFn: (body: TodoInput) => api.post('/todos', body),
    onSuccess: () => {
      onDone()
      void changed()
    },
  })
}
