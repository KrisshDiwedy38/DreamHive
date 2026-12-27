import { Check, Ellipsis, Eye, EyeOff, Globe, LockKeyhole } from 'lucide-react'
import {
  useEffect, useId, useRef, useState,
  type ComponentProps, type PointerEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react'
import { ApiError } from '../api/error'
import type { Person, Section, Visibility } from '../api/types'
import { useUser } from '../api/queries'
import { cx } from '../lib/cx'
import { initials } from '../lib/format'
import s from '../styles/ui.module.css'
import { Bob, type Pose } from './Bob'

export function Avatar({ person, size }: { person: Person; size?: 'm' | 'l' }) {
  if (person.photo) return <img className={cx(s.av, size && s[size])} src={person.photo} alt="" />
  // Half the people get a white circle, always the same ones.
  const sum = [...person.username].reduce((total, letter) => total + letter.charCodeAt(0), 0)
  return (
    <span className={cx(s.av, size && s[size], sum % 2 === 0 && s.light)} aria-hidden="true">
      {initials(person.display_name)}
    </span>
  )
}

export function VisTag({ isPublic }: { isPublic: boolean }) {
  return isPublic
    ? <span className={s.vis}><Globe aria-hidden /> Public</span>
    : <span className={cx(s.vis, s.private)}><LockKeyhole aria-hidden /> Only you</span>
}

export function Checkbox({ checked, label, onChange, disabled }: {
  checked: boolean; label: string; onChange?: (checked: boolean) => void; disabled?: boolean
}) {
  const className = cx(s.box, checked && s.on)
  const tick = checked && <Check aria-hidden />
  // Someone else's list: just show it.
  if (!onChange) return <span className={className} role="img" aria-label={checked ? 'Done' : 'Not done'}>{tick}</span>
  return (
    <button
      type="button" role="checkbox" aria-checked={checked} aria-label={label} disabled={disabled}
      className={className} onClick={() => onChange(!checked)}
    >
      {tick}
    </button>
  )
}

/** Pick one of a few, side by side. */
export function Choice<T extends string>({ value, options, onChange, label, full }: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  label: string
  full?: boolean
}) {
  return (
    <div className={cx(s.choice, full && s.full)} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value} type="button" aria-pressed={option.value === value}
          className={cx(option.value === value && s.on)} onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

// Forms

type FieldProps = { label: string; hint?: ReactNode; error?: string }

function FieldShell({ id, label, hint, error, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className={s.field}>
      <label htmlFor={id}>{label}</label>
      {children}
      {(error || hint) && (
        <small id={`${id}-note`} className={cx(error && s.error)} role={error ? 'alert' : undefined}>{error || hint}</small>
      )}
    </div>
  )
}

const fieldProps = (id: string, { hint, error }: Omit<FieldProps, 'label'>) => ({
  id,
  className: s.input,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': hint || error ? `${id}-note` : undefined,
})

export function Field({ label, hint, error, ...input }: FieldProps & ComponentProps<'input'>) {
  const id = useId()
  const [shown, setShown] = useState(false)
  const box = <input {...fieldProps(id, { hint, error })} {...input} type={shown ? 'text' : input.type} />
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      {input.type !== 'password' ? box : (
        <div className={s.password}>
          {box}
          <button type="button" className={s.eye} aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>
            {shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          </button>
        </div>
      )}
    </FieldShell>
  )
}

export function TextField({ label, hint, error, ...input }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <textarea {...fieldProps(id, { hint, error })} {...input} />
    </FieldShell>
  )
}

export function SelectField({ label, hint, error, ...input }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <select {...fieldProps(id, { hint, error })} {...input} />
    </FieldShell>
  )
}

export function VisibilityField({ section, value, onChange }: {
  section: Section; value: Visibility; onChange: (value: Visibility) => void
}) {
  const setting = useUser().privacy[section] === 'public' ? 'Public' : 'Only you'
  return (
    <SelectField label="Who can see this" value={value} onChange={(e) => onChange(e.target.value as Visibility)}>
      <option value="follow">Same as my settings ({setting})</option>
      <option value="public">Public</option>
      <option value="only_me">Only you</option>
    </SelectField>
  )
}

/** The message for a form, when no field already shows it. */
export function FormError({ error, shown = [] }: { error: unknown; shown?: string[] }) {
  if (!error) return null
  if (error instanceof ApiError && Object.keys(error.fields).some((field) => shown.includes(field))) return null
  return <p className={s.error} role="alert" style={{ marginTop: 16 }}>{(error as Error).message}</p>
}

export const fieldErrors = (error: unknown) => (error instanceof ApiError ? error.fields : {})

// Things that open

/** The browser's own dialog keeps focus inside and closes on Escape. On phones it's a bottom sheet. */
export function Dialog({ title, onClose, children, hideTitle, className }: {
  title: string; onClose: () => void; children: ReactNode; hideTitle?: boolean; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // Straight to the first field. Without a form, the browser picks.
    dialog.querySelector<HTMLElement>('form :is(input:not([hidden]), textarea)')?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref} className={cx(s.dialog, className)} aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // The dimmed part belongs to the dialog element. Only a press that starts there closes it.
      onPointerDown={(event) => event.target === ref.current && isOutside(event, ref.current) && onClose()}
    >
      <button type="button" className={s.grab} aria-label="Close" onClick={onClose} {...dragDown(ref, onClose)} />
      <h2 id={titleId} className={hideTitle ? 'sr-only' : undefined}>{title}</h2>
      {children}
    </dialog>
  )
}

function isOutside(event: PointerEvent, element: HTMLElement) {
  const box = element.getBoundingClientRect()
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

function dragDown(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  let from: number | null = null
  const move = (distance: number) => {
    ref.current!.style.transform = distance > 0 ? `translateY(${distance}px)` : ''
  }
  return {
    onPointerDown: (event: PointerEvent) => {
      from = event.clientY
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove: (event: PointerEvent) => from !== null && move(event.clientY - from),
    onPointerUp: (event: PointerEvent) => {
      const distance = from === null ? 0 : event.clientY - from
      from = null
      if (distance > 80) onClose()
      else move(0)
    },
    onPointerCancel: () => {
      from = null
      move(0)
    },
  }
}

export function Confirm({ title, text, action, onConfirm, onClose, busy }: {
  title: string; text: string; action: string; onConfirm: () => void; onClose: () => void; busy?: boolean
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className={s.sub}>{text}</p>
      <div className={s.actions}>
        <button className={s.btn} disabled={busy} onClick={onConfirm}>{action}</button>
        <button className={cx(s.btn, s.plain)} onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  )
}

/** The three dots. */
export function Menu({ label, items, outlined }: {
  label: string; items: { label: string; onClick: () => void }[]; outlined?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    ref.current!.querySelector<HTMLElement>('[role=menuitem]')!.focus()
    const onPress = (event: Event) => !ref.current!.contains(event.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', onPress)
    return () => document.removeEventListener('pointerdown', onPress)
  }, [open])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) return
    const all = [...ref.current!.querySelectorAll<HTMLElement>('[role=menuitem]')]
    const at = all.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
      ref.current!.querySelector('button')!.focus()
    } else if (event.key === 'ArrowDown') all[(at + 1) % all.length].focus()
    else if (event.key === 'ArrowUp') all[(at - 1 + all.length) % all.length].focus()
    else if (event.key === 'Tab') return setOpen(false)
    else return
    event.preventDefault()
  }

  return (
    <div ref={ref} style={{ position: 'relative' }} onKeyDown={onKeyDown}>
      <button
        type="button" className={cx(s.icon, outlined && s.outlined)} aria-label={label}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
      >
        <Ellipsis aria-hidden />
      </button>
      {open && (
        <div className={s.menu} role="menu">
          {items.map((item) => (
            <button
              key={item.label} type="button" role="menuitem" tabIndex={-1}
              onClick={() => {
                setOpen(false)
                item.onClick()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Loading, empty and broken

export const Loading = () => <p className={s.loading} role="status">Loading</p>

export function Empty({ pose, title, text, children, height }: {
  pose?: Pose; title: string; text?: string; children?: ReactNode; height?: number
}) {
  return (
    <div className={s.state}>
      {pose && <Bob pose={pose} height={height} />}
      <h2>{title}</h2>
      {text && <p style={{ color: 'var(--soft)' }}>{text}</p>}
      {children}
    </div>
  )
}

export function Broken({ error, retry }: { error: unknown; retry: () => void }) {
  const offline = error instanceof ApiError && error.status === 0
  return (
    <Empty
      pose="tangled" title={offline ? "You're offline" : 'Something got tangled'}
      text={error instanceof Error ? error.message : undefined}
    >
      <button className={s.btn} onClick={retry}>Try again</button>
    </Empty>
  )
}

/** For a small part of a page, where Bob would be too much. */
export function TryAgain({ what, retry }: { what: string; retry: () => void }) {
  return (
    <p className={s.partError} role="alert">
      We couldn't load {what}. <button type="button" className={s.link} onClick={retry}>Try again</button>
    </p>
  )
}

type QueryLike = { isPending: boolean; isError: boolean; data: unknown; error: unknown; refetch: () => unknown }

/** What to show instead of the page while there's nothing to show yet. Null when there is. */
export function waiting(query: QueryLike): ReactNode {
  if (query.data !== undefined) return null // Old data beats an error page.
  if (query.isPending) return <Loading />
  if (query.isError) return <Broken error={query.error} retry={() => void query.refetch()} />
  return null
}

export const isMissing = (error: unknown) => error instanceof ApiError && error.status === 404

export function ShowMore({ query }: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }
}) {
  if (!query.hasNextPage) return null
  return (
    <div style={{ display: 'grid', placeItems: 'center', padding: '24px 0' }}>
      <button className={cx(s.btn, s.white)} disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        Show more
      </button>
    </div>
  )
}
