import { useMutation } from '@tanstack/react-query'
import { ChevronLeft } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { api } from '../api/client'
import { queryClient } from '../api/queryClient'
import { useGet, useUser } from '../api/queries'
import type { Me, PersonCard } from '../api/types'
import { Bob } from '../components/Bob'
import { HexGrid, HexRow, type HexCell } from '../components/Hex'
import { BottomBar } from '../components/Page'
import { Avatar, Dialog, Field, FormError, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { inWords, plural } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import s from './Onboarding.module.css'

type NewHabit = { name: string; times_per_week: number }
type Suggestions = { habits: NewHabit[]; people: PersonCard[] }
const MAX_HABITS = 3

export function OnboardingPage() {
  const me = useUser()
  const phone = useIsPhone()
  const navigate = useNavigate()
  const query = useGet<Suggestions>(['onboarding'], '/onboarding')
  const [step, setStep] = useState(1)
  const [goal, setGoal] = useState('')
  const [own, setOwn] = useState<NewHabit[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [follow, setFollow] = useState<string[]>([])
  const [writing, setWriting] = useState(false)

  const habits = [...(query.data?.habits ?? []), ...own]
  const finish = useMutation({
    mutationFn: (skip: boolean) => api.post('/onboarding/complete', skip ? {} : {
      goal: goal.trim(), habits: habits.filter((habit) => picked.includes(habit.name)), follow,
    }),
    onSuccess: () => {
      queryClient.setQueryData(['me'], (old: Me) => ({ ...old, onboarding_done: true }))
      navigate('/dashboard', { replace: true })
      void queryClient.invalidateQueries()
    },
  })
  // Not while finishing: the new `me` arrives a moment before the page changes.
  if (me.onboarding_done && !finish.isSuccess) return <Navigate to="/dashboard" replace />

  const togglePerson = (name: string) =>
    setFollow(follow.includes(name) ? follow.filter((one) => one !== name) : [...follow, name])
  const toggleHabit = (name: string) => {
    if (picked.includes(name)) setPicked(picked.filter((one) => one !== name))
    else if (picked.length < MAX_HABITS) setPicked([...picked, name])
  }

  const cells: HexCell[] = [
    ...habits.map((habit): HexCell => ({
      key: habit.name,
      label: habit.name,
      look: picked.includes(habit.name) ? 'done' : 'open',
      pressed: picked.includes(habit.name),
      onClick: () => toggleHabit(habit.name),
    })),
    ...(picked.length < MAX_HABITS || own.length === 0
      ? [{ key: 'own', label: 'Write your own', look: 'add' as const, onClick: () => picked.length < MAX_HABITS && setWriting(true) }]
      : []),
  ]

  const steps: Record<number, { title: string; lead: string; next: string; body: ReactNode }> = {
    1: {
      title: 'What are you building first?',
      lead: 'One goal is enough. You can add milestones later.',
      next: goal.trim() ? 'Continue' : 'Decide later',
      body: (
        <>
          <div className={s.goal}>
            <Field label="Your goal" value={goal} maxLength={120} autoFocus={!phone} placeholder="Launch my side project" onChange={(e) => setGoal(e.target.value)} />
          </div>
          <div className={s.bob} style={{ marginTop: 32 }}><Bob pose="waving" height={200} /></div>
        </>
      ),
    },
    2: {
      title: 'Pick up to three habits',
      lead: phone ? 'Small ones you can do most days.' : 'Small ones you can do most days. You can change them later.',
      next: picked.length ? `Continue with ${plural(picked.length, 'habit')}` : 'Continue without habits',
      body: waiting(query) ?? <div className={s.cells}><HexGrid cells={cells} columns={phone ? 2 : 4} r={phone ? 75 : 95} /></div>,
    },
    3: {
      title: 'Follow a few people',
      lead: 'You see what they build in your feed, and they see what you share.',
      next: follow.length ? `Follow ${inWords(follow.length)} and finish` : 'Finish',
      body: waiting(query) ?? (
        <div className={s.people}>
          {query.data!.people.map((person) => {
            const on = follow.includes(person.username)
            return (
              <div key={person.username} className={ui.person}>
                <Avatar person={person} size="m" />
                <div><b>{person.display_name}</b><span className={ui.soft}>{person.bio || `@${person.username}`}</span></div>
                <button className={cx(ui.btn, ui.small, ui.end, on && ui.white)} aria-pressed={on} onClick={() => togglePerson(person.username)}>
                  {on ? 'Following' : 'Follow'}<span className="sr-only"> {person.display_name}</span>
                </button>
              </div>
            )
          })}
          {!query.data!.people.length && <p className={s.lead}>You're early. There's nobody to suggest yet.</p>}
        </div>
      ),
    },
  }
  const { title, lead, next, body } = steps[step]
  const goOn = () => (step === 3 ? finish.mutate(false) : setStep(step + 1))
  const skip = <button className={cx(!phone && ui.link)} disabled={finish.isPending} onClick={() => finish.mutate(true)}>{phone ? 'Skip' : 'Skip for now'}</button>
  const onward = <button className={cx(ui.btn, ui.tall, ui.big)} disabled={finish.isPending} onClick={goOn}>{next}</button>

  return (
    <main className={s.page}>
      <title>Welcome · DreamHive</title>
      <div className={s.top}>
        {!phone && <div className={s.brand}><img className="logo" src="/logo.png" alt="" />DreamHive</div>}
        {phone && (step > 1 ? <button aria-label="Back" onClick={() => setStep(step - 1)}><ChevronLeft aria-hidden /></button> : <span />)}
        {skip}
      </div>
      <div className={s.steps}>
        <HexRow levels={[1, 2, 3].map((one) => (one < step ? 3 : 0))} r={14} outlined={step - 1} label={phone ? `Step ${step} of 3` : undefined} />
        {!phone && <span className={ui.soft}>Step {step} of 3</span>}
      </div>
      <h1>{title}</h1>
      <p className={s.lead}>{lead}</p>
      {body}
      <FormError error={finish.error} />
      {phone ? <BottomBar>{onward}</BottomBar> : (
        <div className={s.buttons}>
          {step > 1 && <button className={cx(ui.btn, ui.tall, ui.white)} onClick={() => setStep(step - 1)}>Back</button>}
          {onward}
        </div>
      )}
      {writing && (
        <OwnHabit
          onClose={() => setWriting(false)}
          onAdd={(name) => {
            if (!habits.some((habit) => habit.name === name)) setOwn([...own, { name, times_per_week: 7 }])
            if (!picked.includes(name)) setPicked([...picked, name])
            setWriting(false)
          }}
        />
      )}
    </main>
  )
}

function OwnHabit({ onAdd, onClose }: { onAdd: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  return (
    <Dialog title="Write your own" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) onAdd(name.trim())
        }}
      >
        <Field label="Habit" value={name} maxLength={120} required autoFocus onChange={(e) => setName(e.target.value)} />
        <div className={ui.actions}><button className={cx(ui.btn, ui.big)}>Add it</button></div>
      </form>
    </Dialog>
  )
}
