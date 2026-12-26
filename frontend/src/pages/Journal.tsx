import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { refresh, usePages, useUser } from '../api/queries'
import type { EntryPreview } from '../api/types'
import { Editor } from '../components/Editor'
import { Page } from '../components/Page'
import { Confirm, Dialog, Empty, Field, Menu, ShowMore, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { longDate, shortWeekday, weekdayName } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import { showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './Journal.module.css'
import { NotFoundPage } from './NotFound'

const useEntries = () => usePages<EntryPreview>(['journal'], '/journal')

const isDay = (text: string) => /^(19|2[01])\d\d-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text)

export function JournalPage() {
  const me = useUser()
  const phone = useIsPhone()
  const { date } = useParams()
  if (date && (!isDay(date) || date > me.today)) return <NotFoundPage />
  if (!phone) return <DeskJournal date={date ?? me.today} />
  return date ? <PhoneEntry date={date} /> : <PhoneList />
}

function List({ current }: { current?: string }) {
  const phone = useIsPhone()
  const query = useEntries()
  return waiting(query) ?? (
    <>
      {query.rows.map(({ date, preview }) => (
        <Link key={date} to={`/journal/${date}`} className={cx(s.entry, date === current && s.on)} aria-current={date === current ? 'page' : undefined}>
          <b>{shortWeekday(date)} {longDate(date)}</b><p className={ui.soft}>{preview || 'Empty'}</p>
        </Link>
      ))}
      {!query.rows.length && !phone && <p className={ui.soft}>Your days show up here once you write.</p>}
      <ShowMore query={query} />
    </>
  )
}

function DeskJournal({ date }: { date: string }) {
  return (
    <Page title="Journal" actions={<><VisTag isPublic={false} /><NewEntry /></>}>
      <div className={s.cols}>
        <aside aria-label="Entries"><List current={date} /></aside>
        <article>
          <Editor
            key={date} date={date}
            top={(status) => (
              <div className={s.top}>
                <p className={ui.soft} role="status">{weekdayName(date)} {longDate(date)}{status && `, ${status.toLowerCase()}`}</p>
                <EntryMenu date={date} />
              </div>
            )}
          />
        </article>
      </div>
    </Page>
  )
}

/** Opens today. If today is already there, asks which day, for the ones you missed. */
function NewEntry() {
  const me = useUser()
  const navigate = useNavigate()
  const entries = useEntries().rows
  const [picking, setPicking] = useState(false)
  const onClick = () => (entries.some((entry) => entry.date === me.today) ? setPicking(true) : navigate(`/journal/${me.today}`))
  return (
    <>
      <button className={ui.btn} onClick={onClick}>New entry</button>
      {picking && (
        <Dialog title="Which day?" onClose={() => setPicking(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setPicking(false)
              navigate(`/journal/${new FormData(event.currentTarget).get('day')}`)
            }}
          >
            <Field label="Day" name="day" type="date" required defaultValue={me.today} min="1900-01-01" max={me.today} />
            <div className={ui.actions}><button className={cx(ui.btn, ui.big)}>Write</button></div>
          </form>
        </Dialog>
      )}
    </>
  )
}

function PhoneList() {
  const query = useEntries()
  return (
    <Page title="Journal" phoneBack={{ to: '/you', label: 'You' }} phoneActions={<VisTag isPublic={false} />}>
      <div style={{ marginTop: 10 }}>
        {query.data && !query.rows.length && <Empty pose="writing" title="Nothing written yet" text="One line about today is enough." />}
        <List />
        <div style={{ padding: '20px', textAlign: query.rows.length ? undefined : 'center' }}><NewEntry /></div>
      </div>
    </Page>
  )
}

function PhoneEntry({ date }: { date: string }) {
  const [status, setStatus] = useState('')
  return (
    <Page
      title="Journal entry" heading={null} phoneBack={{ to: '/journal', label: 'Journal' }} bare
      backActions={<div className={ui.row}><span className={ui.soft} role="status" style={{ fontSize: 15 }}>{status}</span><EntryMenu date={date} /></div>}
    >
      <div className={s.write}>
        <Editor
          key={date} date={date}
          top={(now) => <><StatusUp status={now} onChange={setStatus} /><div className={s.top}><span className={ui.soft} style={{ fontSize: 15 }}>{weekdayName(date)} {longDate(date)}</span><VisTag isPublic={false} /></div></>}
        />
      </div>
    </Page>
  )
}

/** The phone shows "Saved" up in the bar, outside the editor that knows about it. */
function StatusUp({ status, onChange }: { status: string; onChange: (status: string) => void }) {
  useEffect(() => onChange(status), [status, onChange])
  return null
}

function EntryMenu({ date }: { date: string }) {
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const written = useEntries().rows.some((entry) => entry.date === date)
  const remove = useMutation({
    mutationFn: () => api.delete(`/journal/${date}`),
    onSuccess: () => {
      void refresh('journal')
      navigate('/journal')
    },
    onError: showError,
  })
  if (!written) return null
  return (
    <>
      <Menu label="More for this entry" items={[{ label: 'Delete entry', onClick: () => setAsking(true) }]} />
      {asking && (
        <Confirm title="Delete this entry?" text="You can't get it back." action="Delete entry" busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setAsking(false)} />
      )}
    </>
  )
}
