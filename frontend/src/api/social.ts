import { useMutation, type InfiniteData } from '@tanstack/react-query'
import { celebrate, showToast } from '../lib/ui'
import { api } from './client'
import { useInstant, refresh } from './queries'
import type { Dashboard, Goal, PageOf, PersonCard, Post, Profile, Reward } from './types'

type Pages<T> = InfiniteData<PageOf<T>>

/** Change every row of a list that came in pages. */
const inPages = <T>(change: (row: T) => T) => (data: Pages<T>): Pages<T> => ({
  ...data, pages: data.pages.map((page) => ({ ...page, results: page.results.map(change) })),
})

export function useLikePost() {
  return useInstant({
    send: ({ post, liked }: { post: Post; liked: boolean }) => {
      const path = `/posts/${post.id}/like`
      return liked ? api.put(path) : api.delete(path)
    },
    show: ({ post, liked }) => {
      const like = (one: Post): Post =>
        one.id !== post.id || one.liked === liked ? one : { ...one, liked, like_count: one.like_count + (liked ? 1 : -1) }
      return [
        ['post', like], ['feed', inPages(like)], ['person-posts', inPages(like)],
        ['dashboard', (data: Dashboard) => ({ ...data, posts: data.posts.map(like) })],
      ]
    },
    keys: ['post'],
  })
}

export function useFollow() {
  return useInstant({
    send: ({ username, follow }: { username: string; follow: boolean }) => {
      const path = `/u/${username}/follow`
      return follow ? api.put(path) : api.delete(path)
    },
    show: ({ username, follow }) => {
      const change = <T extends PersonCard>(person: T): T =>
        person.username === username ? { ...person, is_following: follow } : person
      return [
        ['person', (person: Profile) => person.username !== username || person.is_following === follow ? person
          : { ...change(person), follower_count: person.follower_count + (follow ? 1 : -1) }],
        ['suggested', (people: PersonCard[]) => people.map(change)],
        ['search', inPages(change)],
        ['people', inPages(change)],
      ]
    },
    keys: ['person', 'feed', 'dashboard'],
  })
}

export type NewPost = {
  text: string
  photo?: string
  milestone?: number
  mark_done?: boolean
  visibility: Post['visibility']
}

export function useCreatePost(onDone: () => void) {
  return useMutation({
    mutationFn: ({ post }: { post: NewPost; goal?: Goal }) => api.post<Post & Reward>('/posts', post),
    onSuccess: (result, { post, goal }) => {
      onDone()
      showToast(post.mark_done ? `Posted, and the milestone is done${result.xp_earned ? `. ${result.xp_earned} XP` : ''}` : 'Posted')
      if (post.mark_done) celebrate(result, goal, post.milestone, true)
      void refresh('feed', 'dashboard', 'person', 'person-posts', 'goal', 'goals', 'me', 'unread', 'calendar')
    },
  })
}
