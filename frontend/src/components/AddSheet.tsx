import { Calendar, ListChecks, MessageCircle, NotebookPen, type LucideIcon } from 'lucide-react'
import { useUser } from '../api/queries'
import { cx } from '../lib/cx'
import { longDate, weekdayName } from '../lib/format'
import { addSheet, showToast, type AddKind } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './AddSheet.module.css'
import { Composer } from './Composer'
import { Editor } from './Editor'
import { EventForm } from './EventForm'
import { NewTodo } from './TodoRow'
import { Dialog } from './ui'

const KINDS: { kind: AddKind; label: string; Icon: LucideIcon }[] = [
  { kind: 'update', label: 'Update', Icon: MessageCircle },
  { kind: 'todo', label: 'To-do', Icon: ListChecks },
  { kind: 'event', label: 'Event', Icon: Calendar },
  { kind: 'journal', label: 'Journal', Icon: NotebookPen },
]

/** The plus button on phones. */
export function AddSheet() {
  const me = useUser()
  const open = addSheet.use()
  if (!open) return null
  const close = () => addSheet.set(null)
  const added = (what: string) => () => {
    close()
    showToast(what)
  }
  return (
    <Dialog title="Add something" hideTitle onClose={close}>
      <div className={s.kinds}>
        {KINDS.map(({ kind, label, Icon }) => (
          <button key={kind} type="button" aria-pressed={open.kind === kind} className={cx(open.kind === kind && s.on)} onClick={() => addSheet.set({ ...open, kind })}>
            <Icon aria-hidden />{label}
          </button>
        ))}
      </div>
      {open.kind === 'update' && <Composer startMilestone={open.milestoneId} onDone={close} />}
      {open.kind === 'todo' && <NewTodo onDone={added('To-do added')} />}
      {open.kind === 'event' && <EventForm onDone={added('Event added')} />}
      {open.kind === 'journal' && (
        <div style={{ paddingTop: 18 }}>
          <Editor
            date={me.today}
            top={(status) => <div className={ui.head}><span className={ui.soft}>{weekdayName(me.today)} {longDate(me.today)}</span><span className={ui.soft} role="status">{status}</span></div>}
          />
          <button className={cx(ui.btn, ui.big)} onClick={close}>Done</button>
        </div>
      )}
    </Dialog>
  )
}
