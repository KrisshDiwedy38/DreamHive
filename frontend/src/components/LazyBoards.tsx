import { useQuery } from '@tanstack/react-query'
import { ApiError } from '../api/error'
import { Page } from './Page'
import { waiting } from './ui'

const RELOADED = 'dh-reloaded-for-boards'

/** Boards bring the drag library along, so their code loads when someone opens one. */
async function loadBoards() {
  try {
    const pages = await import('../pages/Boards')
    sessionStorage.removeItem(RELOADED)
    return pages
  } catch (error) {
    try {
      await fetch('/', { method: 'HEAD', cache: 'no-store' })
    } catch {
      throw new ApiError(0, {}) // No connection, so show the usual offline message.
    }
    // The site answers but the file is gone, because a newer version went online while this
    // tab was open. Loading the page again gets the new one. Only once, so it can't go on forever.
    if (sessionStorage.getItem(RELOADED)) throw error
    sessionStorage.setItem(RELOADED, 'yes')
    location.reload()
    return new Promise<never>(() => {}) // Keep showing "Loading" until the reload.
  }
}

export function LazyBoards({ page }: { page: 'BoardsPage' | 'BoardPage' }) {
  const query = useQuery({ queryKey: ['boards-code'], queryFn: loadBoards, staleTime: Infinity, gcTime: Infinity })
  const wait = waiting(query)
  if (wait) return <Page title="Boards" heading={null}>{wait}</Page>
  const Boards = query.data![page]
  return <Boards />
}
