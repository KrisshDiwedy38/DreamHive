/** Every failed request ends up as one of these. `status` is 0 when the server couldn't be reached. */
export class ApiError extends Error {
  status: number
  /** The whole answer. The journal sends the saved text along with a 409. */
  data: Record<string, unknown>

  constructor(status: number, data: Record<string, unknown>) {
    super(messageFrom(status, data))
    this.status = status
    this.data = data
  }

  /** Messages that belong next to a form field, like { email: 'That email is already in use.' } */
  get fields(): Record<string, string> {
    const entries = Object.entries(this.data).filter(([key]) => key !== 'detail')
    return Object.fromEntries(entries.map(([key, value]) => [key, firstText(value)]))
  }
}

function firstText(value: unknown): string {
  return String(Array.isArray(value) ? value[0] : value)
}

function messageFrom(status: number, data: Record<string, unknown>): string {
  if (status === 0) return "We can't reach DreamHive. Check your internet and try again."
  if (typeof data.detail === 'string') return data.detail
  if (status >= 500) return 'Something broke on our side. Try again in a minute.'
  const [first] = Object.values(data)
  return first === undefined ? 'That didn’t work. Try again.' : firstText(first)
}
