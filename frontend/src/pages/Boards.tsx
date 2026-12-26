import {
  closestCorners, DndContext, DragOverlay, KeyboardCode, KeyboardSensor, MeasuringStrategy, PointerSensor, useDroppable, useSensor,
  useSensors, type DragEndEvent, type DragOverEvent, type KeyboardCoordinateGetter, type UniqueIdentifier,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useMutation } from '@tanstack/react-query'
import { Calendar, Check, ChevronRight, Plus } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { refresh, useGet, useInstant } from '../api/queries'
import type { Board, BoardRow, Card, Column } from '../api/types'
import { Page } from '../components/Page'
import { GoalSelect } from '../components/TodoRow'
import {
  Confirm, Dialog, Empty, Field, fieldErrors, FormError, isMissing, Menu, SelectField, TextField, VisTag, waiting,
} from '../components/ui'
import { cx } from '../lib/cx'
import { shortDate } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import { showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './Boards.module.css'
import { NotFoundPage } from './NotFound'

const useBoards = () => useGet<BoardRow[]>(['boards'], '/boards')
const boardChanged = () => refresh('board', 'boards', 'calendar', 'goal', 'activity')
const toGoals = { to: '/goals', label: 'Goals' }

/** Opens the first board, or offers to make one. */
export function BoardsPage() {
  const query = useBoards()
  const [adding, setAdding] = useState(false)
  if (query.data?.length) return <Navigate to={`/boards/${query.data[0].id}`} replace />
  return (
    <Page title="Boards" phoneBack={toGoals}>
      {waiting(query) ?? (
        <Empty pose="tangled" title="No boards yet" text="Good for work with lots of small pieces. Only you can see them.">
          <button className={ui.btn} onClick={() => setAdding(true)}>New board</button>
        </Empty>
      )}
      {adding && <BoardDialog onClose={() => setAdding(false)} />}
    </Page>
  )
}

/** Take a card out and put it in a column at a position. */
function placeCard(columns: Column[], card: Card, columnId: number, position: number): Column[] {
  return columns.map((column) => {
    const cards = column.cards.filter((one) => one.id !== card.id)
    if (column.id === columnId) cards.splice(position, 0, { ...card, column: columnId })
    return { ...column, cards }
  })
}

type Move = { card: Card; column: number; position: number }

const useMoveCard = () =>
  useInstant({
    send: ({ card, column, position }: Move) => api.post(`/cards/${card.id}/move`, { column, position }),
    show: ({ card, column, position }) => [
      ['board', (board: Board) => board.columns.some((one) => one.id === column)
        ? { ...board, columns: placeCard(board.columns, card, column, position) } : board],
    ],
    keys: ['board', 'boards', 'calendar', 'activity'],
  })

type Open =
  | { kind: 'edit' | 'delete' | 'new-board' | 'new-column' }
  | { kind: 'card' | 'move'; card: Card }
  | { kind: 'new-card' | 'column'; column: Column }

export function BoardPage() {
  const id = Number(useParams().id)
  const phone = useIsPhone()
  const navigate = useNavigate()
  const query = useGet<Board>(['board', id], `/boards/${id}`)
  const boards = useBoards().data ?? []
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  const remove = useMutation({
    mutationFn: () => api.delete(`/boards/${id}`),
    onSuccess: async () => {
      await refresh('boards') // First, so /boards doesn't send us back here.
      navigate('/boards', { replace: true })
      void refresh('goal', 'calendar')
    },
    onError: showError,
  })

  if (isMissing(query.error)) return <NotFoundPage />
  const wait = waiting(query)
  if (wait) return <Page title="Board" heading={null} phoneBack={toGoals}>{wait}</Page>
  const board = query.data!

  const menu = (
    <Menu
      label="More for this board" outlined={!phone}
      items={[
        ...(phone ? boards.filter((one) => one.id !== id).map((one) => ({ label: `Open ${one.title}`, onClick: () => navigate(`/boards/${one.id}`) })) : []),
        ...(phone ? [{ label: 'New board', onClick: () => setOpen({ kind: 'new-board' }) }] : []),
        { label: 'Edit board', onClick: () => setOpen({ kind: 'edit' }) },
        { label: 'Add column', onClick: () => setOpen({ kind: 'new-column' }) },
        { label: 'Delete board', onClick: () => setOpen({ kind: 'delete' }) },
      ]}
    />
  )
  return (
    <Page
      title={board.title} phoneBack={toGoals} backActions={menu}
      sub={board.goal && !phone ? <>Linked to <Link to={`/goals/${board.goal}`}>{board.goal_title}</Link></> : undefined}
      actions={<><VisTag isPublic={false} /><button className={ui.btn} onClick={() => setOpen({ kind: 'new-card', column: board.columns[0] })}>Add card</button>{menu}</>}
    >
      {phone ? <PhoneBoard key={id} board={board} onOpen={setOpen} /> : (
        <>
          <nav className={ui.tabs} aria-label="Boards">
            {boards.map((one) => (
              <Link key={one.id} to={`/boards/${one.id}`} className={cx(one.id === id && ui.on)} aria-current={one.id === id ? 'page' : undefined}>{one.title}</Link>
            ))}
            <button onClick={() => setOpen({ kind: 'new-board' })}>New board</button>
          </nav>
          <DeskBoard key={id} board={board} onOpen={setOpen} />
        </>
      )}
      {open?.kind === 'new-board' && <BoardDialog onClose={close} />}
      {open?.kind === 'edit' && <BoardDialog board={board} onClose={close} />}
      {open?.kind === 'new-column' && <ColumnDialog board={board} onClose={close} />}
      {open?.kind === 'column' && <ColumnDialog board={board} column={open.column} onClose={close} />}
      {open?.kind === 'new-card' && <CardDialog board={board} column={open.column} onClose={close} />}
      {open?.kind === 'card' && <CardDialog board={board} card={open.card} onClose={close} />}
      {open?.kind === 'move' && <MoveDialog board={board} card={open.card} onOpenCard={() => setOpen({ kind: 'card', card: open.card })} onClose={close} />}
      {open?.kind === 'delete' && (
        <Confirm
          title={`Delete "${board.title}"?`} text="Its columns and cards go too. You can't get them back." action="Delete board"
          busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={close}
        />
      )}
    </Page>
  )
}

/** What's inside a card. */
function CardBody({ card, done }: { card: Card; done: boolean }) {
  const due = card.due_date && !done && <span className={s.due}><Calendar aria-hidden /><span className="sr-only">Due</span>{shortDate(card.due_date)}</span>
  return (
    <>
      {done && <span className={cx(ui.box, ui.on)} style={{ animation: 'none' }} role="img" aria-label="Done"><Check aria-hidden /></span>}
      <span>{card.title}</span>{due}
    </>
  )
}

// Laptops: drag with the mouse, or Space and the arrow keys.

const columnKey = (column: Column) => `column-${column.id}`

const ARROWS: Record<string, { columns: number; places: number }> = {
  ArrowLeft: { columns: -1, places: 0 },
  ArrowRight: { columns: 1, places: 0 },
  ArrowUp: { columns: 0, places: -1 },
  ArrowDown: { columns: 0, places: 1 },
}

/**
 * Where an arrow key takes the card: one place up or down, or to the same place one column over.
 * dnd-kit's own version picks whatever is nearest, and skips columns when they differ in length.
 */
const nextPlace: KeyboardCoordinateGetter = (event, { context }) => {
  const arrow = ARROWS[event.code]
  if (!arrow || !context.active) return
  event.preventDefault()
  const { droppableContainers: places, droppableRects: rects } = context
  const held = places.get(context.active.id)?.data.current?.sortable
  const over = context.over?.data.current?.sortable
  const here = over?.containerId === held?.containerId ? over : held
  if (!here) return

  const columns = places.getEnabled().filter((place) => place.data.current?.cards)
    .sort((a, b) => (rects.get(a.id)?.left ?? 0) - (rects.get(b.id)?.left ?? 0))
  const column = columns[columns.findIndex((one) => one.id === here.containerId) + arrow.columns]
  if (!column) return
  const cards: UniqueIdentifier[] = column.data.current!.cards
  const place = here.index + arrow.places
  if (arrow.places && !(place in cards)) return
  const target = rects.get(cards[Math.min(place, cards.length - 1)] ?? column.id)
  return target && { x: target.left, y: target.top }
}

function DeskBoard({ board, onOpen }: { board: Board; onOpen: (open: Open) => void }) {
  const move = useMoveCard()
  // While dragging, this copy is on screen and the real board stays as it was.
  const [draft, setDraft] = useState<Column[] | null>(null)
  const [held, setHeld] = useState<Card | null>(null)
  const columns = draft ?? board.columns
  const sensors = useSensors(
    // A few pixels first, so a plain click still opens the card.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: nextPlace,
      // Enter opens the card, so only Space picks it up.
      keyboardCodes: { start: [KeyboardCode.Space], cancel: [KeyboardCode.Esc], end: [KeyboardCode.Space, KeyboardCode.Enter] },
    }),
  )

  /** Which column and place an id on screen stands for. It can be a card or a whole column. */
  function find(id: UniqueIdentifier) {
    const column = columns.find((one) => columnKey(one) === id || one.cards.some((card) => card.id === id))
    if (!column) return null
    const at = column.cards.findIndex((card) => card.id === id)
    return { column, position: at < 0 ? column.cards.length : at }
  }
  function onDragOver({ active, over }: DragOverEvent) {
    const from = find(active.id)
    const to = over && find(over.id)
    if (held && from && to && from.column.id !== to.column.id) setDraft(placeCard(columns, held, to.column.id, to.position))
  }
  function onDragEnd({ active, over }: DragEndEvent) {
    const to = find(over?.id ?? active.id)
    const card = held
    setHeld(null)
    if (!card || !to) return setDraft(null)
    const last = to.column.cards.filter((one) => one.id !== card.id).length
    const position = Math.min(to.position, last)
    if (to.column.id === card.column && position === card.position) return setDraft(null)
    setDraft(placeCard(columns, card, to.column.id, position))
    // The copy stays until the server has answered, so the card never jumps back for a moment.
    move.mutate({ card, column: to.column.id, position }, { onSettled: () => setDraft(null) })
  }
  const say = (id: UniqueIdentifier) => {
    const place = find(id)
    return place ? `${place.column.title}, place ${place.position + 1}` : ''
  }

  return (
    <DndContext
      sensors={sensors} collisionDetection={closestCorners}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={({ active }) => {
        setDraft(board.columns)
        setHeld(board.columns.flatMap((column) => column.cards).find((card) => card.id === active.id) ?? null)
      }}
      onDragOver={onDragOver} onDragEnd={onDragEnd}
      onDragCancel={() => {
        setHeld(null)
        setDraft(null)
      }}
      accessibility={{
        screenReaderInstructions: { draggable: 'Press Enter to open the card. Press Space to pick it up, move it with the arrow keys, and press Space again to drop it. Escape puts it back.' },
        announcements: {
          onDragStart: () => `Picked up ${held?.title ?? 'the card'}.`,
          onDragOver: ({ over }) => (over ? `Over ${say(over.id)}.` : undefined),
          onDragEnd: ({ over }) => (over ? `Dropped in ${say(over.id)}.` : 'Dropped.'),
          onDragCancel: () => 'Put back.',
        },
      }}
    >
      <div className={s.columns}>
        {columns.map((column) => (
          <DropColumn key={column.id} column={column} onOpen={() => onOpen({ kind: 'column', column })}>
            {column.cards.map((card) => (
              <DragCard key={card.id} card={card} done={column.is_done} onOpen={() => onOpen({ kind: 'card', card })} />
            ))}
          </DropColumn>
        ))}
      </div>
      <DragOverlay>
        {held && <div className={cx(s.card, s.held)}><CardBody card={held} done={false} /></div>}
      </DragOverlay>
    </DndContext>
  )
}

function DropColumn({ column, onOpen, children }: { column: Column; onOpen: () => void; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: columnKey(column), data: { cards: column.cards.map((card) => card.id) } })
  return (
    <SortableContext id={columnKey(column)} items={column.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
      <section ref={setNodeRef} className={s.column} aria-label={column.title}>
        <h2 style={{ fontSize: 16 }}>
          <button className={s.columnTitle} title="Change this column" onClick={onOpen}>
            <span className={ui.clamp}>{column.title}</span><span className={ui.soft}>{column.cards.length}</span>
          </button>
        </h2>
        {children}
      </section>
    </SortableContext>
  )
}

function DragCard({ card, done, onOpen }: { card: Card; done: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id })
  return (
    <div
      ref={setNodeRef} className={cx(s.card, s.drag, done && s.done, isDragging && s.leaving)}
      style={{ transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined, transition }}
      {...attributes} {...listeners} onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !isDragging) {
          event.preventDefault() // Or the same key press also submits the form that opens.
          onOpen()
        } else {
          listeners?.onKeyDown(event)
        }
      }}
    >
      <CardBody card={card} done={done} />
    </div>
  )
}

// Phones: one column at a time, and a tap opens the "Move this card" sheet.

function PhoneBoard({ board, onOpen }: { board: Board; onOpen: (open: Open) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const pageWidth = () => (ref.current!.firstElementChild as HTMLElement).offsetWidth + 12
  const onScroll = () => {
    const { scrollLeft, clientWidth, scrollWidth } = ref.current!
    const atEnd = scrollLeft + clientWidth >= scrollWidth - 2
    setAt(atEnd ? board.columns.length - 1 : Math.round(scrollLeft / pageWidth()))
  }
  return (
    <>
      <div className={cx(ui.tabs, s.tabs)}>
        {board.columns.map((column, index) => (
          <button key={column.id} aria-pressed={index === at} className={cx(index === at && ui.on)} onClick={() => ref.current!.scrollTo({ left: index * pageWidth(), behavior: 'smooth' })}>
            {column.title} {column.cards.length}
          </button>
        ))}
      </div>
      <div className={s.pages} ref={ref} onScroll={onScroll}>
        {board.columns.map((column) => (
          <section key={column.id} className={s.page} aria-label={column.title}>
            {column.cards.map((card) => (
              <button key={card.id} className={cx(s.card, column.is_done && s.done)} onClick={() => onOpen({ kind: 'move', card })}>
                <CardBody card={card} done={column.is_done} />
              </button>
            ))}
            <div className={ui.head}>
              <button className={s.addCard} onClick={() => onOpen({ kind: 'new-card', column })}><Plus aria-hidden />Add card</button>
              <button className={ui.link} aria-label={`Edit column ${column.title}`} onClick={() => onOpen({ kind: 'column', column })}>Edit column</button>
            </div>
          </section>
        ))}
      </div>
    </>
  )
}

function MoveDialog({ board, card, onOpenCard, onClose }: {
  board: Board; card: Card; onOpenCard: () => void; onClose: () => void
}) {
  const move = useMoveCard()
  const [due, setDue] = useState(card.due_date ?? '')
  const saveDue = useMutation({
    mutationFn: () => api.patch(`/cards/${card.id}`, { due_date: due || null }),
    onSuccess: boardChanged,
    onError: showError,
  })
  // Phones send a change for every part of the date, so it's saved once, on the way out.
  const leave = (then: () => void) => {
    if (due !== (card.due_date ?? '')) saveDue.mutate()
    then()
  }
  const moveTo = (column: number, position: number) =>
    leave(() => {
      move.mutate({ card, column, position })
      onClose()
    })
  return (
    <Dialog title={`Move ${card.title}`} hideTitle onClose={() => leave(onClose)}>
      <p className={ui.soft} style={{ fontSize: 15 }}>Move this card</p>
      <h2 style={{ fontSize: 24, margin: '2px 0 14px' }}>{card.title}</h2>
      {board.columns.map((column) => column.id === card.column
        ? <div key={column.id} className={s.option}>{column.title}<span className={ui.soft}>Here now</span></div>
        : <button key={column.id} className={s.option} onClick={() => moveTo(column.id, column.cards.length)}>{column.title}<ChevronRight aria-hidden /></button>)}
      {card.position > 0 && <button className={s.option} onClick={() => moveTo(card.column, card.position - 1)}>Move up<ChevronRight aria-hidden /></button>}
      <label className={s.option}>Due date<input type="date" value={due} onChange={(event) => setDue(event.target.value)} /></label>
      <button className={cx(ui.btn, ui.big)} style={{ marginTop: 14 }} onClick={() => leave(onOpenCard)}>Open card</button>
    </Dialog>
  )
}

// Dialogs

function CardDialog({ board, card, column, onClose }: { board: Board; card?: Card; column?: Column; onClose: () => void }) {
  const move = useMoveCard()
  const [form, setForm] = useState({ title: card?.title ?? '', notes: card?.notes ?? '', due_date: card?.due_date ?? '' })
  const [columnId, setColumnId] = useState(card?.column ?? column!.id)
  const done = () => {
    onClose()
    void boardChanged()
  }
  const save = useMutation({
    mutationFn: async () => {
      const body = { ...form, due_date: form.due_date || null }
      if (!card) return void (await api.post(`/columns/${columnId}/cards`, body))
      await api.patch(`/cards/${card.id}`, body)
      if (columnId !== card.column) {
        const end = board.columns.find((one) => one.id === columnId)!.cards.length
        await api.post(`/cards/${card.id}/move`, { column: columnId, position: end })
      }
    },
    onSuccess: done,
  })
  const remove = useMutation({ mutationFn: () => api.delete(`/cards/${card!.id}`), onSuccess: done, onError: showError })
  const errors = fieldErrors(save.error)
  return (
    <Dialog title={card ? 'Edit card' : 'Add a card'} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Field label="Title" value={form.title} maxLength={120} required error={errors.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <TextField label="Notes" value={form.notes} maxLength={5000} rows={4} error={errors.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <div className={ui.pair}>
          <SelectField label="Column" value={columnId} onChange={(e) => setColumnId(Number(e.target.value))}>
            {board.columns.map((one) => <option key={one.id} value={one.id}>{one.title}</option>)}
          </SelectField>
          <Field label="Due" type="date" value={form.due_date} error={errors.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
        </div>
        <FormError error={save.error} shown={['title', 'notes', 'due_date']} />
        <div className={ui.actions}>
          <button className={cx(ui.btn, ui.big)} disabled={save.isPending}>{card ? 'Save' : 'Add card'}</button>
          {card && card.position > 0 && (
            <button
              type="button" className={cx(ui.btn, ui.white)}
              onClick={() => {
                move.mutate({ card, column: card.column, position: card.position - 1 })
                onClose()
              }}
            >
              Move up
            </button>
          )}
          {card && <button type="button" className={cx(ui.btn, ui.plain)} disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</button>}
        </div>
      </form>
    </Dialog>
  )
}

function ColumnDialog({ board, column, onClose }: { board: Board; column?: Column; onClose: () => void }) {
  const [title, setTitle] = useState(column?.title ?? '')
  const done = () => {
    onClose()
    void boardChanged()
  }
  const save = useMutation({
    mutationFn: () => column ? api.patch(`/columns/${column.id}`, { title }) : api.post(`/boards/${board.id}/columns`, { title }),
    onSuccess: done,
  })
  const move = useMutation({
    mutationFn: (by: number) => api.patch(`/columns/${column!.id}`, { position: column!.position + by }),
    onSuccess: done,
    onError: showError,
  })
  const remove = useMutation({ mutationFn: () => api.delete(`/columns/${column!.id}`), onSuccess: done })
  const error = save.error ?? remove.error
  return (
    <Dialog title={column ? 'Edit column' : 'Add a column'} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Field label="Name" value={title} maxLength={120} required error={fieldErrors(save.error).title} onChange={(e) => setTitle(e.target.value)} />
        <FormError error={error} shown={['title']} />
        <div className={ui.actions} style={{ flexWrap: 'wrap' }}>
          <button className={cx(ui.btn, ui.big)} disabled={save.isPending}>{column ? 'Save' : 'Add column'}</button>
          {column && column.position > 0 && <button type="button" className={cx(ui.btn, ui.white)} onClick={() => move.mutate(-1)}>Move left</button>}
          {column && column.position < board.columns.length - 1 && <button type="button" className={cx(ui.btn, ui.white)} onClick={() => move.mutate(1)}>Move right</button>}
          {column && !column.is_done && <button type="button" className={cx(ui.btn, ui.plain)} disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</button>}
        </div>
      </form>
    </Dialog>
  )
}

function BoardDialog({ board, onClose }: { board?: Board; onClose: () => void }) {
  const navigate = useNavigate()
  const [title, setTitle] = useState(board?.title ?? '')
  const [goal, setGoal] = useState(board?.goal ?? null)
  const save = useMutation({
    mutationFn: () => board ? api.patch<Board>(`/boards/${board.id}`, { title, goal }) : api.post<Board>('/boards', { title, goal }),
    onSuccess: (saved) => {
      onClose()
      void boardChanged()
      if (!board) navigate(`/boards/${saved.id}`)
    },
  })
  const errors = fieldErrors(save.error)
  return (
    <Dialog title={board ? 'Edit board' : 'New board'} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Field label="Name" value={title} maxLength={120} required error={errors.title} onChange={(e) => setTitle(e.target.value)} />
        <GoalSelect value={goal} onChange={setGoal} error={errors.goal} />
        <FormError error={save.error} shown={['title', 'goal']} />
        <div className={ui.actions}><button className={cx(ui.btn, ui.big)} disabled={save.isPending}>{board ? 'Save' : 'Create board'}</button></div>
      </form>
    </Dialog>
  )
}
