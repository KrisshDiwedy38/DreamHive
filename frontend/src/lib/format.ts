/**
 * Dates from the API are plain days like '2026-12-25'. They're read as UTC and shown as UTC,
 * so the browser's own time zone can never move them to another day.
 */

const DAY_MS = 86_400_000

const toUtc = (day: string) => new Date(`${day}T00:00:00Z`)
const toDay = (date: Date) => date.toISOString().slice(0, 10)

function part(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(toUtc(day))
}

export const addDays = (day: string, count: number) =>
  toDay(new Date(toUtc(day).getTime() + count * DAY_MS))

export const daysBetween = (from: string, to: string) =>
  Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / DAY_MS)

/** 0 is Monday, 6 is Sunday. */
export const weekdayIndex = (day: string) => (toUtc(day).getUTCDay() + 6) % 7
export const weekStart = (day: string) => addDays(day, -weekdayIndex(day))
export const dayNumber = (day: string) => Number(day.slice(8))

export const addMonths = (firstOfMonth: string, count: number) => {
  const date = toUtc(firstOfMonth)
  date.setUTCMonth(date.getUTCMonth() + count, 1)
  return toDay(date)
}

export const weekdayName = (day: string) => part(day, { weekday: 'long' })
export const shortWeekday = (day: string) => part(day, { weekday: 'short' })
export const monthName = (day: string) => part(day, { month: 'long' })
/** The first three letters, because en-GB writes 'Sept'. */
export const shortMonth = (day: string) => monthName(day).slice(0, 3)

export const shortDate = (day: string) => `${dayNumber(day)} ${shortMonth(day)}`
export const longDate = (day: string) => `${dayNumber(day)} ${monthName(day)}`
export const fullDate = (day: string) => `${weekdayName(day)}, ${longDate(day)}`

/** 'Today', 'Tomorrow', 'Mon 28 Dec', or with the year when it's far away. */
export function dueLabel(day: string, today: string): string {
  const away = daysBetween(today, day)
  if (away === 0) return 'Today'
  if (away === 1) return 'Tomorrow'
  if (away === -1) return 'Yesterday'
  const year = day.slice(0, 4) === today.slice(0, 4) || Math.abs(away) < 180 ? '' : ` ${day.slice(0, 4)}`
  return `${shortWeekday(day)} ${shortDate(day)}${year}`
}

/** The API sends times in the person's own zone, so the clock time is already in the text. */
export const clockTime = (iso: string) => iso.slice(11, 16)

/** The day a moment fell on, in the given zone. */
export function dayIn(zone: string, moment: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(moment)
}

export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The day something was finished, in the viewer's zone. The API sends that moment in UTC. */
export const doneDay = (iso: string, zone = browserZone()) => dayIn(zone, new Date(iso))

/** '12 min', '2 hours', 'Yesterday', 'Monday', '3 Dec'. With `suffix`, '12 min ago'. */
export function timeAgo(iso: string, suffix = true): string {
  const moment = new Date(iso)
  const minutes = Math.floor((Date.now() - moment.getTime()) / 60_000)
  const ago = suffix ? ' ago' : ''
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min${ago}`

  const zone = browserZone()
  const day = dayIn(zone, moment)
  const today = dayIn(zone, new Date())
  const daysAgo = daysBetween(day, today)
  const hours = Math.floor(minutes / 60)
  if (daysAgo === 0 || hours < 6) return `${hours} ${hours === 1 ? 'hour' : 'hours'}${ago}`
  if (daysAgo === 1) return 'Yesterday'
  if (daysAgo < 7) return suffix ? weekdayName(day) : shortWeekday(day)
  return day.slice(0, 4) === today.slice(0, 4) ? shortDate(day) : `${shortDate(day)} ${day.slice(0, 4)}`
}

/** '30 min', '2 hours', '1 h 15 min'. */
export function duration(startIso: string, endIso: string): string {
  const minutes = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${minutes} min`
  if (rest === 0) return hours === 1 ? '1 hour' : `${hours} hours`
  return `${hours} h ${rest} min`
}

const WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
]
export const inWords = (count: number) => WORDS[count] ?? String(count)
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en')} ${count === 1 ? one : many}`

export function initials(name: string): string {
  const words = name.trim().split(/\s+/)
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]]
  return letters.map((word) => [...word][0] ?? '').join('').toUpperCase()
}
