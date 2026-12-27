import { useMutation } from '@tanstack/react-query'
import { ChevronRight, Image as ImageIcon, Target, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api/client'
import { isPublic, useGoals, useUser } from '../api/queries'
import { DRAFT_PREFIX } from '../api/session'
import { useCreatePost } from '../api/social'
import type { Goal, Milestone, Setting } from '../api/types'
import { cx } from '../lib/cx'
import { useIsPhone } from '../lib/hooks'
import { showError, showToast } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './Composer.module.css'
import { HexRow } from './Hex'
import { uploadPhoto } from './photo'
import { Avatar, FormError, VisTag } from './ui'

type Photo = { file: File; preview: string }

/** An update that isn't posted yet, kept in this tab in case it reloads or the login ends. */
type Draft = { text: string; milestoneId?: number; visibility: Setting; start: string }

function readDraft(key: string): Draft | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/** Write an update. A box on laptops, the first tab of the Add sheet on phones. */
export function Composer({ startText = '', startMilestone, onDone }: {
  startText?: string; startMilestone?: number; onDone?: () => void
}) {
  const me = useUser()
  const phone = useIsPhone()
  const draftKey = `${DRAFT_PREFIX}post:${me.username}`
  // What this one was opened with. A draft that began the same way carries on. Opened with
  // something else, such as another milestone, it starts new.
  const start = startText || startMilestone ? `${startMilestone ?? ''}:${startText}` : ''
  const [draft] = useState(() => {
    const saved = readDraft(draftKey)
    return saved && (!start || saved.start === start) ? saved : null
  })
  const [text, setText] = useState(draft?.text ?? startText)
  const [milestoneId, setMilestoneId] = useState(draft ? draft.milestoneId : startMilestone)
  // Kept too, so something meant for "Only you" can't come back as public.
  const [visibility, setVisibility] = useState<Setting>(draft?.visibility ?? 'public')
  const [photo, setPhoto] = useState<Photo | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const upload = useMutation({ mutationFn: uploadPhoto })
  const create = useCreatePost(() => {
    sessionStorage.removeItem(draftKey) // Here too, because onDone can close this before the effect runs.
    setText('')
    setMilestoneId(undefined)
    removePhoto()
    onDone?.()
  })

  useEffect(() => {
    if (text.trim()) sessionStorage.setItem(draftKey, JSON.stringify({ text, milestoneId, visibility, start } satisfies Draft))
    else sessionStorage.removeItem(draftKey)
  }, [draftKey, text, milestoneId, visibility, start])

  const preview = photo?.preview
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  // Only goals that are public can be linked, finished ones too.
  const goals = [...(useGoals().data ?? []), ...(useGoals('finished').data ?? [])]
    .filter((goal) => goal.milestones.length && isPublic(goal.visibility, me, 'goals'))
  const goal = goals.find((one) => one.milestones.some((m) => m.id === milestoneId))
  const milestone = goal?.milestones.find((m) => m.id === milestoneId)

  function pickPhoto(file: File | undefined) {
    if (!file) return
    setPhoto({ file, preview: URL.createObjectURL(file) })
    upload.mutate(file)
  }
  function removePhoto() {
    setPhoto(null)
    upload.reset()
  }
  function submit() {
    if (create.isPending) return
    create.mutate({
      goal,
      post: {
        text, visibility, photo: photo ? upload.data?.key : undefined,
        milestone: milestone?.id, mark_done: Boolean(milestone && !milestone.done),
      },
    })
  }

  const write = (
    <textarea
      className={s.text} value={text} maxLength={1000} rows={phone ? 3 : 2} placeholder="What did you work on?"
      aria-label="What did you work on?" autoFocus={phone || Boolean(startText || startMilestone)}
      onChange={(event) => setText(event.target.value)}
    />
  )
  const file = (
    <input
      ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden
      onChange={(event) => {
        pickPhoto(event.target.files?.[0])
        event.target.value = ''
      }}
    />
  )
  const photoBox = photo && (
    <div>
      <div className={s.photo}>
        <img src={photo.preview} alt="The photo you picked" />
        <button type="button" aria-label="Remove photo" onClick={removePhoto}><X aria-hidden /></button>
      </div>
      {upload.isPending && <p className={ui.soft} role="status">Uploading the photo</p>}
      {upload.error && (
        <p className={ui.error} role="alert">
          The photo didn't upload. {upload.error.message}{' '}
          <button type="button" className={ui.link} onClick={() => upload.mutate(photo.file)}>Try again</button>
        </p>
      )}
    </div>
  )
  const linked = goal && milestone && <LinkedMilestone goal={goal} milestone={milestone} onRemove={() => setMilestoneId(undefined)} />
  const pickMilestone = (
    <select aria-label="Link a milestone" value={milestoneId ?? ''} onChange={(e) => setMilestoneId(Number(e.target.value) || undefined)}>
      <option value="">{goals.length ? 'No milestone' : 'No public goals with milestones yet'}</option>
      {goals.map((one) => (
        <optgroup key={one.id} label={one.title}>
          {one.milestones.map((m) => <option key={m.id} value={m.id}>{m.title}{m.done ? ' (done)' : ''}</option>)}
        </optgroup>
      ))}
    </select>
  )
  const who = (inside: ReactNode, className: string) => (
    <button
      type="button" className={className} aria-label={`Who can see this: ${visibility === 'public' ? 'Public' : 'Only you'}`}
      onClick={() => setVisibility(visibility === 'public' ? 'only_me' : 'public')}
    >
      {inside}<VisTag isPublic={visibility === 'public'} />
    </button>
  )
  const send = (
    <button
      className={cx(ui.btn, ui.big, !phone && ui.end)}
      disabled={!text.trim() || create.isPending || upload.isPending || (photo !== null && !upload.data) || !me.email_confirmed}
    >
      Post update
    </button>
  )
  const problem = <FormError error={create.error} />
  const onSubmit = (event: { preventDefault: () => void }) => {
    event.preventDefault()
    submit()
  }

  if (phone) {
    return (
      <form className={s.sheet} onSubmit={onSubmit}>
        {file}{write}{photoBox}{linked}
        {!linked && <label className={s.option}><Target aria-hidden />Link a milestone<ChevronRight aria-hidden />{pickMilestone}</label>}
        {!photo && <button type="button" className={s.option} onClick={() => picker.current!.click()}><ImageIcon aria-hidden />Add a photo<ChevronRight aria-hidden /></button>}
        {who('Who can see this', s.option)}
        {!me.email_confirmed && <ConfirmFirst />}
        {problem}
        <div style={{ marginTop: 14 }}>{send}</div>
      </form>
    )
  }
  return (
    <form className={cx(ui.panel, s.box)} onSubmit={onSubmit}>
      {file}
      <div className={s.write}><Avatar person={me} size="m" />{write}</div>
      {photoBox}{linked}
      <div className={s.tools}>
        <button type="button" className={s.tool} onClick={() => picker.current!.click()}><ImageIcon aria-hidden />Photo</button>
        <label className={s.tool}><Target aria-hidden />Link a milestone{pickMilestone}</label>
        {who(null, s.tool)}
        {send}
      </div>
      {!me.email_confirmed && <ConfirmFirst />}
      {problem}
    </form>
  )
}

function LinkedMilestone({ goal, milestone, onRemove }: { goal: Goal; milestone: Milestone; onRemove: () => void }) {
  const at = goal.milestones.indexOf(milestone)
  const place = `ilestone ${at + 1} of ${goal.milestones.length}`
  return (
    <div className={s.linked}>
      <div>
        <b className={ui.clamp}>{goal.title}</b>
        <div className={ui.soft}>{milestone.done ? `M${place}, done` : `Fills m${place}`}: {milestone.title}</div>
      </div>
      <div className={ui.row}>
        <HexRow levels={goal.milestones.map((m, index) => (m.done || index === at ? 3 : 0))} r={10} outlined={at} perRow={8} />
        <button type="button" className={ui.icon} aria-label="Don't link a milestone" onClick={onRemove}><X aria-hidden /></button>
      </div>
    </div>
  )
}

/** Posting and replying need a confirmed email. */
export function ConfirmFirst() {
  const resend = useMutation({
    mutationFn: () => api.post<{ detail: string }>('/auth/verify-email/resend'),
    onSuccess: ({ detail }) => showToast(detail),
    onError: showError,
  })
  return (
    <div className={s.confirm}>
      <span>Confirm your email before you post. We sent you a link.</span>
      <button type="button" className={ui.link} disabled={resend.isPending} onClick={() => resend.mutate()}>Send it again</button>
    </div>
  )
}
