import { ApiError } from './error'
import { queryClient } from './queryClient'
import { session } from './session'

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
type Options = { body?: unknown; keepalive?: boolean }

const REFRESHED_AT = 'dh-refreshed-at'

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => postOnce<T>(path, body),
  put: <T>(path: string, body?: unknown, keepalive = false) =>
    request<T>('PUT', path, { body, keepalive }),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, { body }),
}

const sending = new Map<string, Promise<unknown>>()

/**
 * A very fast double click sends the same form twice, before the page can switch the button
 * off. While the first one is on its way, the second gets the same answer and isn't sent.
 * Without a body there's nothing to save twice, and two photos do need two upload links.
 */
function postOnce<T>(path: string, body: unknown): Promise<T> {
  const content = JSON.stringify(body)
  if (content === '{}') return request<T>('POST', path, { body })
  const key = `${path} ${content}`
  const same = sending.get(key)
  if (same) return same as Promise<T>
  const answer = request<T>('POST', path, { body }).finally(() => sending.delete(key))
  sending.set(key, answer)
  return answer
}

/** Send a request. If the 15-minute login ran out, renew it once and send it again. */
async function request<T>(method: Method, path: string, options: Options = {}): Promise<T> {
  const startedAt = Date.now()
  let response = await send(method, path, options)

  if (response.status === 401 && session.user) {
    const renewed = await renewLogin(startedAt)
    // A failed renewal clears the cookies, so public pages still load, as a visitor.
    response = await send(method, path, options)
    if (!renewed) {
      session.end(true)
      queryClient.setQueryData(['me'], null)
    }
  }

  const data = await readBody(response)
  if (!response.ok) throw new ApiError(response.status, data as Record<string, unknown>)
  return data as T
}

async function send(method: Method, path: string, { body, keepalive }: Options): Promise<Response> {
  const headers: Record<string, string> = {}
  if (method !== 'GET') headers['X-CSRFToken'] = await csrfToken()
  const isFile = body instanceof Blob
  if (body !== undefined) headers['Content-Type'] = isFile ? body.type : 'application/json'

  return reach(`/api${path}`, {
    method,
    headers,
    keepalive,
    body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
  })
}

/** fetch() only throws when there was no answer at all. */
async function reach(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch {
    throw new ApiError(0, {})
  }
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return {}
  try {
    return await response.json()
  } catch {
    // An HTML error page, usually because Django isn't running.
    throw new ApiError(response.ok ? 502 : response.status, {})
  }
}

async function csrfToken(): Promise<string> {
  const read = () => document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1]
  if (!read()) await reach('/api/auth/csrf')
  return read() ?? ''
}

/**
 * Each refresh token works once. If two tabs used the same one, the second would be logged out.
 * The lock is shared by every tab, and the saved time tells the others it's already been done.
 */
function renewLogin(requestStartedAt: number): Promise<boolean> {
  const renew = async () => {
    if (Number(localStorage.getItem(REFRESHED_AT)) > requestStartedAt) return true
    const response = await send('POST', '/auth/refresh', { body: {} })
    if (response.ok) {
      localStorage.setItem(REFRESHED_AT, String(Date.now()))
      return true
    }
    if (response.status === 401) return false
    throw new ApiError(response.status, {}) // Server trouble. The login may still be fine.
  }
  // Browsers only offer locks on https and localhost.
  return navigator.locks ? navigator.locks.request('dh-refresh', renew) : renew()
}
