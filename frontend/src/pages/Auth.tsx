import { useMutation, useQuery } from '@tanstack/react-query'
import { ChevronLeft } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import { ApiError } from '../api/error'
import { queryClient } from '../api/queryClient'
import { useMe } from '../api/queries'
import { session } from '../api/session'
import type { Me } from '../api/types'
import { HexGrid, HexRow, type HexCell } from '../components/Hex'
import { Avatar, Broken, Empty, Field, fieldErrors, FormError, Loading } from '../components/ui'
import { cx } from '../lib/cx'
import { useIsPhone, useSettled } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import s from './Auth.module.css'

const Brand = () => <div className={s.brand}><img className="logo" src="/logo.png" alt="" />DreamHive</div>

/** Only ever go back to a page of ours, never to a link someone made up. */
function useNext() {
  const next = useSearchParams()[0].get('next') ?? ''
  return /^\/(?![/\\])/.test(next) ? next : '/dashboard'
}

function useStartSession() {
  const navigate = useNavigate()
  return (me: Me, to: string) => {
    session.start(me.username)
    queryClient.clear()
    queryClient.setQueryData(['me'], me)
    navigate(to, { replace: true })
  }
}

const readForm = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault()
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
}

export function LoginPage() {
  const me = useMe()
  const next = useNext()
  const phone = useIsPhone()
  const start = useStartSession()
  const { state } = useLocation()
  const login = useMutation({
    mutationFn: (body: Record<string, string>) => api.post<Me>('/auth/login', body),
    onSuccess: (person) => start(person, next),
  })
  if (me) return <Navigate to={next} replace />

  const notice = state?.message ?? (state?.expired ? 'Please log in again.' : null)
  const fields = (
    <>
      {notice && !login.error && <p className={s.notice} role="status">{notice}</p>}
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <FormError error={login.error} />
      <Link to="/reset" className={cx(ui.link, s.forgot)}>Forgot your password?</Link>
    </>
  )
  const button = <button className={cx(ui.btn, ui.tall, ui.big, !phone && s.submit)} disabled={login.isPending}>Log in</button>
  const other = <p className={s.other}>New here? <Link to="/signup" className={ui.link}>Create an account</Link></p>
  const title = <title>Log in · DreamHive</title>

  if (phone) {
    return (
      <main className={s.phone}>
        {title}
        <form className={s.login} onSubmit={(event) => login.mutate(readForm(event))}>
          <img className={cx('logo', s.bigLogo)} src="/logo.png" alt="" />
          <h1>Welcome back</h1>
          {fields}
          <div className={s.bottom}>{button}{other}</div>
        </form>
      </main>
    )
  }
  return (
    <main className={s.split}>
      {title}
      <form className={s.form} onSubmit={(event) => login.mutate(readForm(event))}>
        <Brand />
        <h1>Welcome back</h1>
        {fields}{button}{other}
      </form>
      <div className={s.art} aria-hidden="true"><SamplePost /></div>
    </main>
  )
}

function SamplePost() {
  const priya = { username: 'priya', display_name: 'Priya N.', photo: null }
  return (
    <div className={s.sample}>
      <div className={ui.row}>
        <Avatar person={priya} size="m" />
        <div><b>Priya N.</b><div className={ui.soft}>2 hours ago</div></div>
      </div>
      <p className={s.text}>Shipped the onboarding redesign today. Four screens down to two.</p>
      <HexRow levels={[3, 3, 3, 0]} r={30} outlined={2} />
      <p className={ui.soft} style={{ marginTop: 8 }}>Milestone 3 of 4, Redesign the app</p>
    </div>
  )
}

const sampleHabits = (last: string): HexCell[] => [
  { key: 1, label: 'Build for an hour', look: 'done' },
  { key: 2, label: 'Write 500 words', look: 'done' },
  { key: 3, label: 'Go for a walk', look: 'next' },
  { key: 4, label: last, look: 'add' },
]

export function SignupPage() {
  const me = useMe()
  const phone = useIsPhone()
  const start = useStartSession()
  const [form, setForm] = useState({ display_name: '', username: '', email: '', password: '' })
  const [step, setStep] = useState(1) // Phones ask for the password on a second screen.
  const username = useUsernameCheck(form.username)
  const signup = useMutation({
    mutationFn: () =>
      api.post<Me>('/auth/signup', { ...form, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    onSuccess: (person) => start(person, '/onboarding'),
    onError: (error) => {
      if (!fieldErrors(error).password) setStep(1)
    },
  })
  if (me) return <Navigate to="/dashboard" replace />

  const errors = fieldErrors(signup.error)
  const input = (name: keyof typeof form) => ({
    name,
    value: form[name],
    required: true,
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  })
  const details = (
    <>
      <Field label="Name" {...input('display_name')} autoComplete="name" maxLength={50} error={errors.display_name} />
      <Field
        label="Username" {...input('username')} autoComplete="username" autoCapitalize="none" spellCheck={false}
        maxLength={20} hint={username.hint} error={username.error ?? errors.username}
      />
      <Field label="Email" {...input('email')} type="email" autoComplete="email" error={errors.email} />
    </>
  )
  const password = (
    <Field
      label="Password" {...input('password')} type="password" autoComplete="new-password" minLength={10}
      hint="At least 10 characters" error={errors.password}
    />
  )
  const problem = <FormError error={signup.error} shown={['display_name', 'username', 'email', 'password']} />
  const title = <title>Create an account · DreamHive</title>

  if (phone) {
    const onSubmit = (event: FormEvent) => {
      event.preventDefault()
      if (step === 2) signup.mutate()
      else if (!username.error) setStep(2)
    }
    return (
      <main className={s.phone}>
        {title}
        {step === 1
          ? <div className={s.top} aria-hidden="true"><HexGrid cells={sampleHabits('Your habit')} columns={2} r={69} font={16} /></div>
          : <button type="button" className={s.back} onClick={() => setStep(1)}><ChevronLeft aria-hidden />Back</button>}
        <form onSubmit={onSubmit}>
          <h1>{step === 1 ? 'Start building in public' : 'Choose a password'}</h1>
          {step === 1 ? details : password}
          {problem}
          <div className={s.bottom}>
            <button className={cx(ui.btn, ui.big)} disabled={signup.isPending}>
              {step === 1 ? 'Next, choose a password' : 'Create account'}
            </button>
            <p className={s.other}>Have an account? <Link to="/login" className={ui.link}>Log in</Link></p>
          </div>
        </form>
      </main>
    )
  }
  return (
    <main className={s.split}>
      {title}
      <div className={s.art} aria-hidden="true">
        <HexGrid cells={sampleHabits('Your next habit')} columns={2} r={101} />
        <p className={cx(ui.note, s.note)}>bob filled two today. your turn.</p>
      </div>
      <form
        className={s.form}
        onSubmit={(event) => {
          event.preventDefault()
          signup.mutate()
        }}
      >
        <Brand />
        <h1>Start building in public</h1>
        {details}{password}{problem}
        <button className={cx(ui.btn, ui.tall, s.submit)} disabled={signup.isPending}>Create account</button>
        <p className={s.other}>Already have an account? <Link to="/login" className={ui.link}>Log in</Link></p>
      </form>
    </main>
  )
}

function useUsernameCheck(typed: string): { hint?: string; error?: string } {
  const username = useSettled(typed.trim())
  const { data } = useQuery({
    queryKey: ['username', username],
    queryFn: () =>
      api.get<{ available: boolean; reason?: string }>(`/auth/username-available?u=${encodeURIComponent(username)}`),
    enabled: username.length > 0,
    retry: false,
  })
  if (!username || username !== typed.trim() || !data) return {}
  return data.available ? { hint: `dreamhive.app/${username.toLowerCase()} is free` } : { error: data.reason }
}

/** The page around both reset steps and the email links. */
function Single({ title, back, children }: { title: string; back?: boolean; children: ReactNode }) {
  const phone = useIsPhone()
  if (phone) {
    return (
      <main className={s.phone}>
        <title>{`${title} · DreamHive`}</title>
        {back ? <Link to="/login" className={s.back}><ChevronLeft aria-hidden />Log in</Link> : <div className={s.back} />}
        {children}
      </main>
    )
  }
  return (
    <main className={s.single}>
      <title>{`${title} · DreamHive`}</title>
      <Brand />
      <div className={s.narrow}>{children}</div>
    </main>
  )
}

export function ResetPage() {
  const phone = useIsPhone()
  const forgot = useMutation({
    mutationFn: (body: Record<string, string>) => api.post<{ detail: string }>('/auth/password/forgot', body),
  })
  return (
    <Single title="Reset your password" back>
      <form onSubmit={(event) => forgot.mutate(readForm(event))}>
        <h1>Reset your password</h1>
        <p className={s.lead}>Enter your email and we'll send you a link. It works for 30 minutes.</p>
        <Field label="Email" name="email" type="email" autoComplete="email" required error={fieldErrors(forgot.error).email} />
        <FormError error={forgot.error} shown={['email']} />
        {forgot.data && <p className={s.notice} role="status">{forgot.data.detail}</p>}
        <div className={phone ? s.bottom : s.submit}>
          <button className={cx(ui.btn, ui.tall, ui.big, ui.wide)} disabled={forgot.isPending}>Send link</button>
        </div>
      </form>
      {!phone && <p className={s.other}>Back to <Link to="/login" className={ui.link}>Log in</Link></p>}
    </Single>
  )
}

export function NewPasswordPage() {
  const { uid, token } = useParams()
  const phone = useIsPhone()
  const navigate = useNavigate()
  const [mismatch, setMismatch] = useState(false)
  const reset = useMutation({
    mutationFn: (password: string) => api.post<{ detail: string }>('/auth/password/reset', { uid, token, password }),
    onSuccess: ({ detail }) => {
      session.end(false)
      queryClient.clear()
      queryClient.setQueryData(['me'], null)
      navigate('/login', { replace: true, state: { message: detail } })
    },
  })
  return (
    <Single title="Set a new password">
      <form
        onSubmit={(event) => {
          const { password, again } = readForm(event)
          setMismatch(password !== again)
          if (password === again) reset.mutate(password)
        }}
      >
        <h1>Set a new password</h1>
        <p className={s.lead}>You'll be logged out everywhere else.</p>
        <Field
          label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required
          hint="At least 10 characters" error={fieldErrors(reset.error).password}
        />
        <Field
          label="Type it again" name="again" type="password" autoComplete="new-password" required
          error={mismatch ? "The two passwords don't match." : undefined}
        />
        <FormError error={reset.error} shown={['password']} />
        <div className={phone ? s.bottom : s.submit}>
          <button className={cx(ui.btn, ui.tall, ui.big, ui.wide)} disabled={reset.isPending}>Save password</button>
        </div>
      </form>
    </Single>
  )
}

export function VerifyEmailPage() {
  const token = useSearchParams()[0].get('token') ?? ''
  const me = useMe()
  // A query and not a mutation, so opening the page confirms exactly once.
  const verify = useQuery({
    queryKey: ['verify', token],
    queryFn: async () => {
      const result = await api.post<{ email: string }>('/auth/verify-email', { token })
      void queryClient.invalidateQueries({ queryKey: ['me'] })
      return result
    },
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const onward = <Link to={me ? '/dashboard' : '/login'} className={ui.btn}>{me ? 'Go to your dashboard' : 'Log in'}</Link>
  return (
    <Single title="Confirm your email">
      <div className={s.body}>
        {verify.isPending && <Loading />}
        {verify.data && <Empty pose="waving" title="Your email is confirmed" text={verify.data.email}>{onward}</Empty>}
        {verify.error && (verify.error instanceof ApiError && verify.error.status === 400
          ? (
            <Empty pose="tangled" title="That link doesn't work" text={
              me && !me.email_confirmed ? 'You can get a new one in Settings.' : verify.error.message}
            >
              {me ? <Link to="/settings/account" className={ui.btn}>Open settings</Link> : onward}
            </Empty>
          )
          : <Broken error={verify.error} retry={() => void verify.refetch()} />)}
      </div>
    </Single>
  )
}
