import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api/client'
import { refresh } from '../api/queries'
import type { Goal, Milestone, Reward, Visibility } from '../api/types'
import { cx } from '../lib/cx'
import { celebrate, showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import { Dialog, Field, fieldErrors, FormError, TextField, VisibilityField } from './ui'

export const goalChanged = () => refresh('goal', 'goals', 'dashboard', 'calendar', 'me')

/** Add a goal, or change one. */
export function GoalDialog({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const navigate = useNavigate()
  const [form, setForm] = useState({
    title: goal?.title ?? '',
    why: goal?.why ?? '',
    due_date: goal?.due_date ?? '',
    visibility: goal?.visibility ?? ('follow' as Visibility),
  })
  const [steps, setSteps] = useState('')
  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, due_date: form.due_date || null }
      if (goal) return api.patch<Goal>(`/goals/${goal.id}`, body)
      const milestones = steps.split('\n').map((line) => ({ title: line.trim() })).filter((m) => m.title)
      return api.post<Goal>('/goals', { ...body, milestones })
    },
    onSuccess: (saved) => {
      onClose()
      void goalChanged()
      if (!goal) navigate(`/goals/${saved.id}`)
    },
  })
  const errors = fieldErrors(save.error)
  return (
    <Dialog title={goal ? 'Edit goal' : 'Add a goal'} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Field label="What are you building?" value={form.title} maxLength={120} required autoFocus error={errors.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <TextField label="Why" value={form.why} maxLength={500} error={errors.why} onChange={(e) => setForm({ ...form, why: e.target.value })} />
        {!goal && <TextField label="First milestones" hint="One on each line. You can add more later." value={steps} error={errors.milestones} onChange={(e) => setSteps(e.target.value)} />}
        <Field label="Due" type="date" value={form.due_date} error={errors.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
        <VisibilityField section="goals" value={form.visibility} onChange={(visibility) => setForm({ ...form, visibility })} />
        <FormError error={save.error} shown={['title', 'why', 'due_date', 'milestones']} />
        <div className={ui.actions}>
          <button className={cx(ui.btn, ui.big)} disabled={save.isPending}>{goal ? 'Save' : 'Add goal'}</button>
        </div>
      </form>
    </Dialog>
  )
}

export function MilestoneDialog({ goalId, milestone, onClose }: {
  goalId: number; milestone?: Milestone; onClose: () => void
}) {
  const [title, setTitle] = useState(milestone?.title ?? '')
  const [due, setDue] = useState(milestone?.due_date ?? '')
  const done = () => {
    onClose()
    void goalChanged()
  }
  const save = useMutation({
    mutationFn: (): Promise<unknown> => {
      const body = { title, due_date: due || null }
      return milestone ? api.patch(`/milestones/${milestone.id}`, body) : api.post(`/goals/${goalId}/milestones`, body)
    },
    onSuccess: done,
  })
  const move = useMutation({
    mutationFn: () => api.patch(`/milestones/${milestone!.id}`, { position: milestone!.position - 1 }),
    onSuccess: done,
    onError: showError,
  })
  const remove = useMutation({
    mutationFn: () => api.delete<Reward & { goal: Goal }>(`/milestones/${milestone!.id}`),
    onSuccess: (result) => {
      done()
      celebrate(result, result.goal) // Deleting the last open one finishes the goal.
    },
    onError: showError,
  })
  const errors = fieldErrors(save.error)
  return (
    <Dialog title={milestone ? 'Edit milestone' : 'Add a milestone'} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Field label="Milestone" value={title} maxLength={120} required autoFocus error={errors.title} onChange={(e) => setTitle(e.target.value)} />
        <Field label="Due" type="date" value={due} error={errors.due_date} onChange={(e) => setDue(e.target.value)} />
        <FormError error={save.error} shown={['title', 'due_date']} />
        <div className={ui.actions} style={{ flexWrap: 'wrap' }}>
          <button className={cx(ui.btn, ui.big)} disabled={save.isPending}>{milestone ? 'Save' : 'Add milestone'}</button>
          {milestone && milestone.position > 0 && <button type="button" className={cx(ui.btn, ui.white)} disabled={move.isPending} onClick={() => move.mutate()}>Move up</button>}
          {milestone && <button type="button" className={cx(ui.btn, ui.plain)} disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</button>}
        </div>
      </form>
    </Dialog>
  )
}
