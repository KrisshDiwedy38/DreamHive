import { useId, type KeyboardEvent, type PointerEvent } from 'react'
import type { Day } from '../api/types'
import { cx } from '../lib/cx'
import { addDays, dayNumber, plural, shortDate, shortMonth, weekdayIndex, weekStart } from '../lib/format'
import s from './Hex.module.css'

const halfWidth = (r: number) => (r * Math.sqrt(3)) / 2

/** The corners of a pointy-side-up hexagon. */
export function hexPoints(x: number, y: number, r: number): string {
  const w = halfWidth(r)
  const corners = [[0, -r], [w, -r / 2], [w, r / 2], [0, r], [-w, r / 2], [-w, -r / 2]]
  return corners.map(([dx, dy]) => `${(x + dx).toFixed(1)},${(y + dy).toFixed(1)}`).join(' ')
}

const levelStyle = (level: number) => ({
  fill: `var(--c${level})`,
  stroke: level === 0 ? 'var(--control)' : `var(--c${level})`,
})

/** A row of small cells: milestones, a week, XP. More than `perRow` wrap like real honeycomb. */
export function HexRow({ levels, r, outlined, perRow = 12, label, fit }: {
  levels: number[]
  r: number
  /** Which cell gets the thick outline: today, or the milestone a post is about. */
  outlined?: number
  perRow?: number
  /** Leave out when the same thing is written next to it. */
  label?: string
  /** Shrink to the space there is. */
  fit?: boolean
}) {
  const pitch = 2 * halfWidth(r) + 2
  const rows = Math.max(1, Math.ceil(levels.length / perRow))
  const width = Math.min(levels.length, perRow) * pitch + 6 + (rows > 1 ? pitch / 2 : 0)
  const height = 2 * r + 6 + (rows - 1) * (1.5 * r + 2)
  const cells = levels.map((level, index) => {
    const row = Math.floor(index / perRow)
    const x = halfWidth(r) + 4 + (index % perRow) * pitch + (row % 2) * (pitch / 2)
    return { level, index, points: hexPoints(x, r + 3 + row * (1.5 * r + 2), r) }
  })
  // The outlined cell goes last so its neighbours don't cover the thick line.
  cells.sort((a, b) => Number(a.index === outlined) - Number(b.index === outlined))
  return (
    <svg
      width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      className={cx(s.row, fit && s.fit)}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    >
      {cells.map(({ level, index, points }) => (
        <polygon
          key={index} points={points} {...levelStyle(level)} strokeWidth={1.2}
          {...(index === outlined && { stroke: 'var(--ink)', strokeWidth: 3 })}
        />
      ))}
    </svg>
  )
}

export function GoalCells({ goal, r, perRow }: {
  goal: { milestones: { done: boolean }[] }; r: number; perRow?: number
}) {
  // A goal without milestones is one empty cell.
  const levels = goal.milestones.length ? goal.milestones.map((m) => (m.done ? 3 : 0)) : [0]
  return <HexRow levels={levels} r={r} perRow={perRow} />
}

const CAL_R = 15.4
const CAL_X = 29.45
const CAL_Y = 25.5
const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun']

/** One cell per day, weeks as columns. The caller passes a text summary. */
export function HexCalendar({ days, today, label, weeks, months, dayLabels }: {
  days: Day[]
  today: string
  label: string
  /** Show only the last few weeks, for phones. */
  weeks?: number
  months?: boolean
  dayLabels?: boolean
}) {
  if (!days.length) return null
  const lastWeek = weekStart(days[days.length - 1].date)
  const earliest = weeks ? addDays(lastWeek, -7 * (weeks - 1)) : days[0].date
  const shown = days.filter((day) => day.date >= earliest)
  const firstWeek = weekStart(shown[0].date)

  const left = dayLabels ? 50.7 : 15.7
  const top = months ? 43 : 19
  const column = (date: string) => Math.round((Date.parse(weekStart(date)) - Date.parse(firstWeek)) / 604_800_000)
  const columns = column(shown[shown.length - 1].date) + 1
  const width = left + (columns - 1) * CAL_X + CAL_X / 2 + 16
  const height = top + 6 * CAL_Y + 21
  const isToday = (day: Day) => day.date === today

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={s.calendar} role="img" aria-label={label}>
      {months && monthLabels(firstWeek, columns).map(({ text, at }) => (
        <text key={at} x={left - 10.7 + at * CAL_X} y={13}>{text}</text>
      ))}
      {dayLabels && DAY_LABELS.map((text, row) => (
        <text key={row} x={0} y={top + 4 + row * CAL_Y}>{text}</text>
      ))}
      {[...shown.filter((day) => !isToday(day)), ...shown.filter(isToday)].map((day) => {
        const row = weekdayIndex(day.date)
        const x = left + column(day.date) * CAL_X + (row % 2) * (CAL_X / 2)
        return (
          <polygon
            key={day.date} points={hexPoints(x, top + row * CAL_Y, CAL_R)} {...levelStyle(day.level)}
            strokeWidth={1} {...(isToday(day) && { stroke: 'var(--ink)', strokeWidth: 3 })}
          >
            <title>{`${shortDate(day.date)}: ${day.done} of ${day.total}`}</title>
          </polygon>
        )
      })}
    </svg>
  )
}

/** The first column of each month. A month that only gets one column at the start is skipped. */
function monthLabels(firstWeek: string, columns: number) {
  const labels: { text: string; at: number }[] = []
  for (let at = 0; at < columns; at++) {
    const monday = addDays(firstWeek, at * 7)
    if (at === 0 || dayNumber(monday) <= 7) labels.push({ text: shortMonth(monday), at })
  }
  if (labels.length > 1 && labels[1].at === 1) labels.shift()
  return labels
}

export type HexCell = {
  key: string | number
  label: string
  /** 'next' is outlined in ink, 'add' is dashed, 'hold' shows how full it is. */
  look: 'done' | 'next' | 'open' | 'add' | 'hold'
  /** A plus sign above the label. */
  small?: '+'
  /** For screen readers, when the label isn't enough. */
  name?: string
  pressed?: boolean
  onClick?: () => void
  onHold?: () => void
}

/** Big cells with words in them: milestones, today's habits, onboarding. */
export function HexGrid({ cells, columns, r, font = 17, shiftFirst, label }: {
  cells: HexCell[]
  columns: number
  r: number
  font?: number
  /** Push the first row in, instead of the second. */
  shiftFirst?: boolean
  label?: string
}) {
  const w = halfWidth(r)
  const pitch = 2 * w + 5.2
  const down = 1.5 * r + 4.5
  const rows = Math.ceil(cells.length / columns)
  const across = Math.min(cells.length, columns)
  const width = across * pitch + (rows > 1 ? pitch / 2 : 0) + 4
  const height = 2 * r + (rows - 1) * down + 10

  return (
    <svg
      width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={s.grid}
      role={label ? 'img' : 'group'} aria-label={label}
    >
      {cells.map((cell, index) => {
        const row = Math.floor(index / columns)
        const shifted = rows > 1 && (row % 2 === 1) !== Boolean(shiftFirst)
        // A last cell on its own tucks under the right side, so the shape stays together.
        const alone = index === cells.length - 1 && index % columns === 0 && row > 0
        const col = alone && !shifted ? Math.min(1, columns - 1) : index % columns
        const x = w + 4.6 + col * pitch + (shifted ? pitch / 2 : 0)
        return <BigCell key={cell.key} cell={cell} x={x} y={r + 5 + row * down} r={r} font={font} />
      })}
    </svg>
  )
}

function BigCell({ cell, x, y, r, font }: { cell: HexCell; x: number; y: number; r: number; font: number }) {
  const { look } = cell
  const clip = useId()
  const points = hexPoints(x, y, r)
  const done = look === 'done'
  const strong = done || look === 'next' || look === 'hold'
  const lineHeight = font + 5
  const plus = cell.small === '+'
  // Short names stay on one line when there's something else under or over them.
  const lines = wrap(cell.label, r, font, look === 'hold' || plus ? 13 : 0)
  let firstLine = y + 5 - ((lines.length - 1) * lineHeight) / 2
  if (done) firstLine = y + r * 0.167
  if (look === 'hold') firstLine = y - (lines.length - 1) * lineHeight
  if (plus) firstLine = y + 22

  const outline = {
    done: { fill: 'var(--c3)', stroke: 'var(--c3)', strokeWidth: 1.5 },
    next: { fill: 'var(--c0)', stroke: 'var(--ink)', strokeWidth: 3 },
    hold: { fill: 'var(--c0)', stroke: 'var(--ink)', strokeWidth: 2.5 },
    open: { fill: 'var(--c0)', stroke: 'var(--control)', strokeWidth: 1.5 },
    add: { fill: 'var(--c0)', stroke: 'var(--control)', strokeWidth: 1.5, strokeDasharray: '6 6' },
  }[look]

  return (
    <g className={cx(s.cell, cell.onClick && s.button)} {...pressable(cell)}>
      <polygon points={points} strokeLinejoin="round" {...outline} />
      {look === 'hold' && (
        <>
          <clipPath id={clip}><polygon points={points} /></clipPath>
          <g clipPath={`url(#${clip})`}>
            <rect className={s.level} x={x - r} y={y + 29} width={2 * r} height={2 * r} fill="var(--c1)" />
          </g>
          <polygon points={points} fill="none" stroke="var(--ink)" strokeWidth={2.5} strokeLinejoin="round" />
          <text x={x} y={y + 22} fontSize={14} fontWeight={500} fill="var(--ink)">Hold to fill</text>
        </>
      )}
      {done && (
        <path
          className={s.tick} d={`M${x - 10} ${y - r * 0.375}l7 7 14-15`} fill="none" stroke="#fff"
          strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"
        />
      )}
      {plus && (
        <path d={`M${x - 11} ${y - 7}h22M${x} ${y - 18}v22`} stroke="var(--soft)" strokeWidth={2.5} strokeLinecap="round" />
      )}
      {lines.map((line, index) => (
        <text
          key={index} x={x} y={firstLine + index * lineHeight} fontSize={font}
          fontWeight={strong ? 600 : 500}
          fill={done ? '#fff' : strong ? 'var(--ink)' : 'var(--soft)'}
        >
          {line}
        </text>
      ))}
    </g>
  )
}

const HOLD_MS = 600

// Outside React on purpose: filling a cell renders it again, and the click that follows the
// long press must still know it was one. Only one finger can hold at a time.
let holdTimer = 0
let wasHeld = false

/** A tap opens, a long press fills. The keyboard gets the tap, and that page has a button. */
function pressable({ name, label, pressed, onClick, onHold }: HexCell) {
  if (!onClick) return {}
  const stop = (event: PointerEvent<SVGGElement>) => {
    clearTimeout(holdTimer)
    event.currentTarget.classList.remove(s.holding)
  }
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': name ?? label,
    'aria-pressed': pressed,
    onClick: () => {
      if (!wasHeld) onClick()
      wasHeld = false
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      onClick()
    },
    ...(onHold && {
      onPointerDown: (event: PointerEvent<SVGGElement>) => {
        wasHeld = false
        event.currentTarget.classList.add(s.holding)
        holdTimer = window.setTimeout(() => {
          wasHeld = true
          onHold()
        }, HOLD_MS)
      },
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop, // The finger started scrolling.
      onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
    }),
  }
}

/** Break a label into lines of about the same length, and cut it if it can't fit. */
function wrap(text: string, r: number, font: number, oneLine: number): string[] {
  const limit = Math.floor((halfWidth(r) * 1.75) / (font * 0.52))
  const words = text.trim().split(/\s+/)
  if (words.length === 1 || text.length <= oneLine) return [cut(text, limit)]

  let best = [text]
  for (let split = 1; split < words.length; split++) {
    const lines = [words.slice(0, split).join(' '), words.slice(split).join(' ')]
    const longest = Math.max(...lines.map((line) => line.length))
    // On a tie the later split wins, which keeps the longer line on top.
    if (longest <= Math.max(...best.map((line) => line.length))) best = lines
  }
  return best.map((line) => cut(line, limit))
}

const cut = (line: string, limit: number) => (line.length > limit ? `${line.slice(0, limit - 1).trimEnd()}…` : line)

/** The 7 days of this week for the top of the phone's Today screen. */
export function HexWeek({ days, today }: { days: Day[]; today: string }) {
  const monday = weekStart(today)
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(monday, index)
    return { date, level: days.find((day) => day.date === date)?.level ?? 0 }
  })
  const daysDone = week.filter((day) => day.level > 0).length
  return (
    <svg
      viewBox="0 0 350 66" className={s.week} role="img"
      aria-label={`${plural(daysDone, 'day')} with a habit done this week`}
    >
      {week.map(({ date, level }, index) => {
        const x = 25 + index * 50
        const look = date === today
          ? { stroke: 'var(--ink)', strokeWidth: 3 }
          : { strokeWidth: 1.5, ...(date > today && { stroke: 'var(--pale)' }) }
        return (
          <g key={date}>
            <polygon points={hexPoints(x, 24, 21)} {...levelStyle(level)} {...look} />
            <text
              x={x} y={63} textAnchor="middle" fontWeight={date === today ? 700 : 500}
              fill={date === today ? 'var(--ink)' : 'var(--faint)'}
            >
              {'MTWTFSS'[index]}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
