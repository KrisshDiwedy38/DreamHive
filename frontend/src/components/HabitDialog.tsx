import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { refresh } from '../api/queries'
import type { Habit, Visibility } from '../api/types'
import { cx } from '../lib/cx'
import ui from '../styles/ui.module.css'
import { Dialog, Field, fieldErrors, FormError, SelectField, VisibilityField } from './ui'

/** Add a habit, or change one. */
export function HabitDialog({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const [form, setForm] = useState({
    name: habit?.name ?? '',
    times_per_week: habit?.times_per_week ?? 7,
    visibility: habit?.visibility ?? ('follow' as Visibility),
  })
  const save = useMutation({
    mutationFn: () => (habit ? api.patch(`/habits/${habit.id}`, form) : api.post('/habits', form)),
    onSuccess: () => {
      onClose()
      void refresh('habits', 'dashboard')
    },
  })
  const errors = fieldErrors(save.error)
  return (
    <Dialog title={habit ? 'Edit habit' : 'Add a habit'} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Field label="Name" value={form.name} maxLength={120} required autoFocus placeholder="Read 10 pages" error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <SelectField label="How often" value={form.times_per_week} error={errors.times_per_week} onChange={(e) => setForm({ ...form, times_per_week: Number(e.target.value) })}>
          <option value={7}>Every day</option>
          {[6, 5, 4, 3, 2].map((times) => <option key={times} value={times}>{times} times a week</option>)}
          <option value={1}>Once a week</option>
        </SelectField>
        <VisibilityField section="habits" value={form.visibility} onChange={(visibility) => setForm({ ...form, visibility })} />
        <FormError error={save.error} shown={['name', 'times_per_week']} />
        <div className={ui.actions}>
          <button className={cx(ui.btn, ui.big)} disabled={save.isPending}>{habit ? 'Save' : 'Add habit'}</button>
        </div>
      </form>
    </Dialog>
  )
}
