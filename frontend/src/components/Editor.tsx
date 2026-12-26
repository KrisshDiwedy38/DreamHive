import { useRef, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import { showToast } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './Editor.module.css'
import { Broken, Loading } from './ui'
import { useEntry, type Conflict, type SaveStatus } from './useEntry'

const STATUS: Record<SaveStatus, string> = { saved: 'Saved', waiting: 'Not saved yet', saving: 'Saving', failed: 'Not saved' }

/** Write in one day. The first line is the title. Give it `key={date}`. */
export function Editor({ date, top }: { date: string; top: (status: string) => ReactNode }) {
  const { text, status, conflict, error, change, settle, load, saveNow } = useEntry(date)
  const body = useRef<HTMLTextAreaElement>(null)
  if (text === null) return error ? <Broken error={error} retry={() => void load()} /> : <Loading />
  if (conflict) return <>{top('')}<PickVersion conflict={conflict} onPick={settle} /></>

  const cut = text.indexOf('\n')
  const first = cut < 0 ? text : text.slice(0, cut)
  const rest = cut < 0 ? '' : text.slice(cut + 1)
  const write = (title: string, words: string) => change(words ? `${title}\n${words}` : title)
  return (
    <>
      {top(!text && status === 'saved' ? '' : STATUS[status])}
      {status === 'failed' && (
        <p className={ui.error} role="alert" style={{ marginTop: 8 }}>
          {(error as Error).message} Your words are safe in this browser.{' '}
          <button className={ui.link} onClick={() => void saveNow()}>Save now</button>
        </p>
      )}
      <textarea
        className={s.title} rows={1} value={first} placeholder="How was today?" aria-label="First line"
        onChange={(event) => {
          // Pasting several lines puts the rest where it belongs.
          const [title, ...lines] = event.target.value.split('\n')
          write(title, [...lines, ...(rest ? [rest] : [])].join('\n'))
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          body.current!.focus()
          body.current!.setSelectionRange(0, 0)
        }}
      />
      <textarea
        ref={body} className={s.body} rows={8} value={rest} maxLength={Math.max(0, 49_999 - first.length)}
        placeholder="Write whatever you want. Only you can read it." aria-label="Entry"
        onChange={(event) => write(first, event.target.value)}
      />
    </>
  )
}

function PickVersion({ conflict: { mine, theirs }, onPick }: { conflict: Conflict; onPick: (text: string) => void }) {
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(() => showToast('Copied'), () => showToast("Copying didn't work. Select the text instead."))
  const version = (title: string, text: string, action: string) => (
    <section className={s.version}>
      <h3>{title}</h3>
      <p>{text || 'Nothing. It was emptied or deleted.'}</p>
      <div className={s.buttons}>
        <button className={cx(ui.btn, ui.small)} onClick={() => onPick(text)}>{action}</button>
        {text && <button className={ui.link} onClick={() => copy(text)}>Copy</button>}
      </div>
    </section>
  )
  return (
    <div role="alertdialog" aria-label="Two versions of this entry" style={{ marginTop: 18 }}>
      <h2>There are two versions of this day</h2>
      <p className={ui.sub}>You wrote in it somewhere else too. Pick the one to keep, or keep both.</p>
      <div className={s.versions}>
        {version('What you wrote here', mine, 'Keep this one')}
        {version("What's saved", theirs.text, 'Keep the saved one')}
      </div>
      <button className={cx(ui.btn, ui.white, ui.big)} style={{ marginTop: 20 }} onClick={() => onPick(`${theirs.text}\n\n${mine}`)}>Keep both in one entry</button>
    </div>
  )
}
