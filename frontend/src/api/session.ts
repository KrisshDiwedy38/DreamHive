/**
 * The login cookies can't be read from JavaScript, so this remembers who is logged in.
 * It only saves visitors a pointless request. The server still decides everything.
 */
const KEY = 'dh-user'

export const DRAFT_PREFIX = 'dh-draft:'

export const session = {
  /** True after a login ran out by itself, so the log in page can say why it showed up. */
  expired: false,

  get user() {
    return localStorage.getItem(KEY)
  },
  start(username: string) {
    session.expired = false
    localStorage.setItem(KEY, username)
  },
  end(expired: boolean) {
    session.expired = expired
    localStorage.removeItem(KEY)
  },
}

/** Unsaved journal text stays in this browser. Logging out on purpose removes it. */
export function forgetDrafts() {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(DRAFT_PREFIX)) localStorage.removeItem(key)
  }
}

// If another tab logs in as someone else, start over so two people's data never mix.
window.addEventListener('storage', (event) => {
  if (event.key === KEY && event.oldValue && event.newValue && event.oldValue !== event.newValue) {
    location.assign('/')
  }
})
