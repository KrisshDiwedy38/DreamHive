import { useMutation } from '@tanstack/react-query'
import { ChevronRight, Globe, LockKeyhole } from 'lucide-react'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, NavLink, useParams } from 'react-router'
import { api } from '../api/client'
import { queryClient } from '../api/queryClient'
import { useInstant, useUser } from '../api/queries'
import { forgetDrafts, session } from '../api/session'
import type { Me, Section, Setting, Theme } from '../api/types'
import { Page } from '../components/Page'
import { uploadPhoto } from '../components/photo'
import { Avatar, Choice, Dialog, Field, fieldErrors, FormError, SelectField, TextField, VisTag } from '../components/ui'
import { cx } from '../lib/cx'
import { useIsPhone } from '../lib/hooks'
import { showError, showToast } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './Settings.module.css'

const SECTIONS: Record<string, { title: string; body: ReactNode }> = {
  account: { title: 'Account', body: <Account /> },
  profile: { title: 'Profile', body: <ProfileForm /> },
  privacy: { title: 'Privacy', body: <Privacy /> },
  appearance: { title: 'Appearance', body: <Appearance /> },
  data: { title: 'Your data', body: <YourData /> },
}

export function SettingsPage() {
  const { section } = useParams()
  const phone = useIsPhone()
  const current = section ? SECTIONS[section] : undefined

  if (phone && !current) {
    return (
      <Page title="Settings" phoneBack={{ to: '/you', label: 'You' }}>
        {Object.entries(SECTIONS).map(([key, { title }]) => (
          <Link key={key} to={`/settings/${key}`} className={s.link}>{title}<ChevronRight aria-hidden /></Link>
        ))}
        <button className={s.link} onClick={logOut}>Log out</button>
      </Page>
    )
  }
  if (!current) return <Navigate to="/settings/account" replace />
  if (phone) {
    return <Page title={current.title} phoneBack={{ to: '/settings', label: 'Settings' }}>{current.body}</Page>
  }
  return (
    <Page title={`${current.title} settings`} heading="Settings">
      <div className={s.grid}>
        <nav aria-label="Settings">
          {Object.entries(SECTIONS).map(([key, { title }]) => (
            <NavLink key={key} to={`/settings/${key}`} className={s.nav}>{title}</NavLink>
          ))}
        </nav>
        <div className={ui.stack}>
          {current.body}
          {section === 'privacy' && <Appearance />}
        </div>
      </div>
    </Page>
  )
}

async function logOut() {
  try {
    await api.post('/auth/logout')
  } catch (error) {
    return showError(error) // Still logged in, so don't pretend otherwise.
  }
  leave()
}

/** A full page load, so nothing private stays in memory. */
function leave() {
  forgetDrafts()
  session.end(false)
  location.assign('/login')
}

const saveMe = (me: Me) => queryClient.setQueryData(['me'], me)

/** The section title. Phones already have it at the top of the screen. */
function Title({ children }: { children: ReactNode }) {
  return useIsPhone() ? null : <h2>{children}</h2>
}

const values = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault()
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
}

function Account() {
  const me = useUser()
  const phone = useIsPhone()
  const resend = useMutation({
    mutationFn: () => api.post<{ detail: string }>('/auth/verify-email/resend'),
    onSuccess: ({ detail }) => showToast(detail),
    onError: showError,
  })
  const email = useMutation({
    mutationFn: (body: Record<string, string>) => api.post<{ detail: string }>('/me/email', body),
    onSuccess: ({ detail }) => showToast(detail),
  })
  const password = useMutation({
    mutationFn: (body: Record<string, string>) => api.post<{ detail: string }>('/me/password', body),
    onSuccess: ({ detail }) => showToast(detail),
  })
  const submit = (mutation: typeof email) => (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget
    mutation.mutate(values(event), { onSuccess: () => form.reset() })
  }
  return (
    <div className={cx(ui.stack, s.stack)}>
      <section>
        <Title>Account</Title>
        <div className={s.set}>
          <div><b>Email</b><p className={ui.soft}>{me.email}{me.email_confirmed ? '' : ', not confirmed yet'}</p></div>
          {me.email_confirmed ? <span /> : (
            <button className={cx(ui.btn, ui.small, ui.white)} disabled={resend.isPending} onClick={() => resend.mutate()}>
              Send the link again
            </button>
          )}
        </div>
      </section>
      <section>
        <h2>Change your email</h2>
        <form className={s.form} onSubmit={submit(email)}>
          <Field label="New email" name="email" type="email" autoComplete="email" required error={fieldErrors(email.error).email} hint="It changes once you open the link we send there" />
          <Field label="Current password" name="current_password" type="password" autoComplete="current-password" required error={fieldErrors(email.error).current_password} />
          <FormError error={email.error} shown={['email', 'current_password']} />
          <div className={ui.actions}><button className={ui.btn} disabled={email.isPending}>Send link</button></div>
        </form>
      </section>
      <section>
        <h2>Change your password</h2>
        <form className={s.form} onSubmit={submit(password)}>
          <Field label="Current password" name="current_password" type="password" autoComplete="current-password" required error={fieldErrors(password.error).current_password} />
          <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required hint="At least 10 characters. You'll be logged out everywhere else." error={fieldErrors(password.error).password} />
          <FormError error={password.error} shown={['password', 'current_password']} />
          <div className={ui.actions}><button className={ui.btn} disabled={password.isPending}>Save password</button></div>
        </form>
      </section>
      {!phone && (
        <section>
          <h2>Log out</h2>
          <button className={cx(ui.btn, ui.white)} style={{ marginTop: 16 }} onClick={logOut}>Log out</button>
        </section>
      )}
    </div>
  )
}

function ProfileForm() {
  const me = useUser()
  const picker = useRef<HTMLInputElement>(null)
  const save = useMutation({
    mutationFn: (body: Record<string, string>) => api.patch<Me>('/me', body),
    onSuccess: (person) => {
      saveMe(person)
      showToast('Saved')
      // A new time zone can move today, and a new name shows everywhere.
      void queryClient.invalidateQueries()
    },
  })
  const photo = useMutation({
    mutationFn: async (file: File | null) => api.patch<Me>('/me', { photo: file ? (await uploadPhoto(file)).key : '' }),
    onSuccess: (person) => {
      saveMe(person)
      void queryClient.invalidateQueries()
    },
    onError: showError,
  })
  const errors = fieldErrors(save.error)
  const zones = Intl.supportedValuesOf('timeZone')
  return (
    <section>
      <Title>Profile</Title>
      <div className={s.set}>
        <Avatar person={me} size="l" />
        <div className={ui.row} style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <input
            ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) photo.mutate(file)
              event.target.value = ''
            }}
          />
          <button className={cx(ui.btn, ui.small, ui.white)} disabled={photo.isPending} onClick={() => picker.current!.click()}>
            {photo.isPending ? 'Saving photo' : 'Change photo'}
          </button>
          {me.photo && <button className={ui.link} disabled={photo.isPending} onClick={() => photo.mutate(null)}>Remove</button>}
        </div>
      </div>
      <form className={s.form} onSubmit={(event) => save.mutate(values(event))}>
        <Field label="Name" name="display_name" defaultValue={me.display_name} maxLength={50} required error={errors.display_name} />
        <TextField label="Bio" name="bio" defaultValue={me.bio} maxLength={160} hint="Up to 160 characters" error={errors.bio} />
        <Field label="Link" name="link" type="url" defaultValue={me.link} placeholder="https://" error={errors.link} />
        <SelectField label="Time zone" name="time_zone" defaultValue={me.time_zone} hint="Decides when your day starts" error={errors.time_zone}>
          {!zones.includes(me.time_zone) && <option>{me.time_zone}</option>}
          {zones.map((zone) => <option key={zone}>{zone}</option>)}
        </SelectField>
        <FormError error={save.error} shown={['display_name', 'bio', 'link', 'time_zone']} />
        <div className={ui.actions}><button className={ui.btn} disabled={save.isPending}>Save profile</button></div>
      </form>
    </section>
  )
}

const SHARED: { key: Section; title: string; text: string }[] = [
  { key: 'goals', title: 'Goals', text: 'Titles, milestones and progress' },
  { key: 'habits', title: 'Habits', text: 'Your honeycomb and streak' },
  { key: 'calendar', title: 'Calendar', text: 'Event names and times' },
  { key: 'todos', title: 'To-do', text: 'Your list and what you finished' },
]

function Privacy() {
  const me = useUser()
  const phone = useIsPhone()
  const change = useInstant({
    send: (body: Partial<Me['privacy']>) => api.patch('/me/privacy', body),
    show: (body) => [['me', (data: Me) => ({ ...data, privacy: { ...data.privacy, ...body } })]],
    keys: ['me', 'person'],
  })
  const lead = "What people see on your profile. You can still change any single goal, habit or event."
  return (
    <section>
      {phone
        ? <p className={s.lead}>{lead}</p>
        : <><h2>What people see on your profile</h2><p className={s.lead}>You can still change any single goal, habit or event.</p></>}
      <div style={{ marginTop: 8 }}>
        {SHARED.map(({ key, title, text }) => (
          <div key={key} className={cx(s.set, s.stacked)}>
            <div><b>{title}</b>{!phone && <p className={ui.soft}>{text}</p>}</div>
            <Choice<Setting>
              full label={title} value={me.privacy[key]} onChange={(value) => change.mutate({ [key]: value })}
              options={[
                { value: 'public', label: <><Globe aria-hidden /> Public</> },
                { value: 'only_me', label: <><LockKeyhole aria-hidden /> Only you</> },
              ]}
            />
          </div>
        ))}
        <div className={s.set}>
          {phone
            ? <b style={{ fontWeight: 500 }}>Journal, always private</b>
            : <div><b>Journal</b><p className={ui.soft}>Always private. Nobody else can open it.</p></div>}
          <VisTag isPublic={false} />
        </div>
      </div>
    </section>
  )
}

function Appearance() {
  const me = useUser()
  const phone = useIsPhone()
  const change = useInstant({
    send: (theme: Theme) => api.patch('/me', { theme }),
    show: (theme) => [['me', (data: Me) => ({ ...data, theme })]],
    keys: ['me'],
  })
  return (
    <section>
      {!phone && <h2>Appearance</h2>}
      <div className={cx(s.set, s.stacked)}>
        <div><b>Theme</b><p className={ui.soft}>Match your device, or pick one</p></div>
        <Choice<Theme>
          full label="Theme" value={me.theme} onChange={(theme) => change.mutate(theme)}
          options={[
            { value: 'device', label: 'Device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
          ]}
        />
      </div>
    </section>
  )
}

function YourData() {
  const [asking, setAsking] = useState(false)
  const remove = useMutation({
    mutationFn: (body: Record<string, string>) => api.delete('/me', body),
    onSuccess: leave,
  })
  return (
    <section>
      <Title>Your data</Title>
      <div className={s.set}>
        <div>
          <b>Delete your account</b>
          <p className={ui.soft}>Removes your profile, posts, goals, habits and journal for good</p>
        </div>
        <button className={cx(ui.btn, ui.small, ui.white)} onClick={() => setAsking(true)}>Delete account</button>
      </div>
      {asking && (
        <Dialog title="Delete your account?" onClose={() => setAsking(false)}>
          <p className={ui.sub}>Everything you made here is deleted right away. There's no way to get it back.</p>
          <form onSubmit={(event) => remove.mutate(values(event))}>
            <Field label="Your password" name="current_password" type="password" autoComplete="current-password" required autoFocus error={fieldErrors(remove.error).current_password} />
            <FormError error={remove.error} shown={['current_password']} />
            <div className={ui.actions}>
              <button className={ui.btn} disabled={remove.isPending}>Delete everything</button>
              <button type="button" className={cx(ui.btn, ui.plain)} onClick={() => setAsking(false)}>Keep my account</button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  )
}
