import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './error'
import type { Me } from './types'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 'always' so being offline gives an error we can show, not a page that loads forever.
      networkMode: 'always',
      staleTime: 10_000,
      // Only a server hiccup is worth a second try. A 404 stays a 404.
      retry: (count, error) => count < 1 && error instanceof ApiError && error.status >= 500,
    },
    mutations: { networkMode: 'always' },
  },
})

/**
 * Forget everything that was loaded and carry on as this person, or as a visitor.
 * 'me' is changed and not removed: the root of the app watches it, and would never hear of a new one.
 */
export function startOver(me: Me | null) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' })
  queryClient.setQueryData(['me'], me)
}
