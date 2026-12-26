import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './error'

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
