import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useMe } from '../api/queries'

const phone = window.matchMedia('(max-width: 699px)')
function watchPhone(onChange: () => void) {
  phone.addEventListener('change', onChange)
  return () => phone.removeEventListener('change', onChange)
}

/** Phones get their own layouts, so this picks between two trees, not just two styles. */
export const useIsPhone = () => useSyncExternalStore(watchPhone, () => phone.matches)

/** The value, but only once it has stopped changing for a moment. */
export function useSettled<T>(value: T, delay = 400): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

/**
 * For buttons a visitor can see but not use. Sends them to log in and back again.
 * Returns true if it did.
 */
export function useLoginGate() {
  const me = useMe()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  return () => {
    if (me) return false
    navigate(`/login?next=${encodeURIComponent(pathname + search)}`)
    return true
  }
}
