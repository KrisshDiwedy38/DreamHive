import { useInfiniteQuery, useMutation, useQuery, type QueryKey } from '@tanstack/react-query'
import { celebrate, showError } from '../lib/ui'
import { api } from './client'
import { ApiError } from './error'
import { queryClient } from './queryClient'
import { session } from './session'
import type {
  Day, Dashboard, Goal, GoalPage, Habit, HabitList, Me, Milestone, PageOf, Reward, Setting, Todo, Visibility,
  Section,
} from './types'

// Who is logged in

async function loadMe(): Promise<Me | null> {
  if (!session.user) return null
  try {
    return await api.get<Me>('/me')
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export const useMeQuery = () => useQuery({ queryKey: ['me'], queryFn: loadMe })

/** Null for a visitor. The layout waits for this, so pages never see it loading. */
export const useMe = (): Me | null => useMeQuery().data ?? null

/** For pages behind the login, where there is always someone. */
export function useUser(): Me {
  const me = useMe()
  if (!me) throw new Error('This page needs a logged in person.')
  return me
}

/** What other people see: the item's own setting, or the one from Settings if it follows that. */
export function isPublic(visibility: Visibility | undefined, me: Me, section: Section): boolean {
  const setting: Setting = !visibility || visibility === 'follow' ? me.privacy[section] : visibility
  return setting === 'public'
}

// Reading

export const useGet = <T>(key: QueryKey, path: string, enabled = true) =>
  useQuery({ queryKey: key, queryFn: () => api.get<T>(path), enabled })

/** For lists that come 20 at a time. */
export function usePages<T>(key: QueryKey, path: string, enabled = true) {
  const query = useInfiniteQuery({
    queryKey: key,
    enabled,
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const cursor = pageParam && `${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(pageParam)}`
      return api.get<PageOf<T>>(path + cursor)
    },
    getNextPageParam: (last) => last.next,
  })
  return { ...query, rows: query.data?.pages.flatMap((page) => page.results) ?? [] }
}

export const useDashboard = () => useGet<Dashboard>(['dashboard'], '/dashboard')
export const useHabits = (archived = false) => useQuery({
  queryKey: ['habits', { archived }],
  queryFn: async () => {
    const list = await api.get<HabitList>(`/habits${archived ? '?archived=true' : ''}`)
    // A tick that's still being saved isn't in this answer yet, so add it.
    const marks = queryClient.getMutationCache().findAll({ mutationKey: MARK_HABIT, status: 'pending' })
    return marks.reduce((data, mark) => withMark(data, mark.state.variables as Mark), list)
  },
})
export const useGoals = (status: 'active' | 'finished' = 'active') =>
  useGet<Goal[]>(['goals', status], `/goals?status=${status}`)
export const useTodos = () => useGet<Todo[]>(['todos'], '/todos')

// Changing things

/** Ask for fresh data wherever one of these is on screen. */
export const refresh = (...keys: string[]) =>
  Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })))

type Patch = [key: string, change: (data: never) => unknown]

/** Change what's on screen right away. Returns a function that puts it back. */
async function showNow(patches: Patch[]) {
  await Promise.all(patches.map(([key]) => queryClient.cancelQueries({ queryKey: [key] })))
  const before = patches.flatMap(([key]) => queryClient.getQueriesData({ queryKey: [key] }))
  for (const [key, change] of patches) {
    queryClient.setQueriesData({ queryKey: [key] }, (data) => (data ? change(data as never) : data))
  }
  return () => before.forEach(([key, data]) => queryClient.setQueryData(key, data))
}

/**
 * One change that shows at once and goes back, with a message, if the server refuses.
 * `keys` are what to load again afterwards.
 */
export function useInstant<Input, Result>(options: {
  send: (input: Input) => Promise<Result>
  show: (input: Input) => Patch[]
  keys: string[]
  mutationKey?: QueryKey
  done?: (result: Result, input: Input) => void
}) {
  return useMutation({
    mutationKey: options.mutationKey,
    mutationFn: options.send,
    onMutate: (input) => showNow(options.show(input)),
    onError: (error, _input, undo) => {
      undo?.()
      showError(error)
    },
    onSuccess: options.done,
    onSettled: () => void refresh(...options.keys),
  })
}

// Ticking

function withHabit(habits: Habit[], id: number, done: boolean): Habit[] {
  return habits.map((habit) => {
    if (habit.id !== id || habit.done_today === done) return habit
    const count = Math.max(0, habit.streak.count + (done ? 1 : -1))
    return { ...habit, done_today: done, streak: { ...habit.streak, count } }
  })
}

/** Same rule as honeycomb_level() on the server. This one only lasts until its answer comes. */
function withToday(days: Day[], today: string, change: number): Day[] {
  return days.map((day) => {
    if (day.date !== today) return day
    const done = day.done + change
    const level = done <= 0 ? 0 : done >= day.total ? 3 : done * 2 > day.total ? 2 : 1
    return { ...day, done, level }
  })
}

const MARK_HABIT = ['mark-habit']
type Mark = { habit: Habit; today: string; done: boolean }

/** The list with one habit ticked or unticked. The same list if it already was. */
function withMark<T extends { habits: Habit[]; days: Day[] }>(data: T, { habit, today, done }: Mark): T {
  if (!data.habits.some((one) => one.id === habit.id && one.done_today !== done)) return data
  return {
    ...data,
    habits: withHabit(data.habits, habit.id, done),
    days: withToday(data.days, today, done ? 1 : -1),
  }
}

export function useMarkHabit() {
  return useInstant({
    mutationKey: MARK_HABIT,
    send: ({ habit, today, done }: Mark) => {
      const path = `/habits/${habit.id}/logs/${today}`
      return done ? api.put<Reward>(path) : api.delete<Reward>(path)
    },
    show: (mark) => {
      const change = <T extends { habits: Habit[]; days: Day[] }>(data: T) => withMark(data, mark)
      return [['dashboard', change], ['habits', change]]
    },
    keys: ['dashboard', 'habits', 'me', 'unread'],
    done: (reward) => celebrate(reward),
  })
}

export function useTickTodo() {
  return useInstant({
    send: ({ id, done }: { id: number; done: boolean }) => api.patch<Todo & Reward>(`/todos/${id}`, { done }),
    show: ({ id, done }) => {
      const tick = <T extends { id: number; done: boolean }>(todos: T[]) =>
        todos.map((todo) => (todo.id === id ? { ...todo, done } : todo))
      return [
        ['todos', tick],
        ['dashboard', (data: Dashboard) => ({ ...data, todos: tick(data.todos) })],
        ['goal', (data: GoalPage) => ({ ...data, todos: tick(data.todos) })],
      ]
    },
    keys: ['todos', 'dashboard', 'goal', 'activity', 'calendar', 'me'],
    done: (reward) => celebrate(reward),
  })
}

function withMilestone<T extends Goal>(goal: T, id: number, done: boolean): T {
  if (!goal.milestones.some((milestone) => milestone.id === id)) return goal
  const milestones = goal.milestones.map((m) => (m.id === id ? { ...m, done } : m))
  return {
    ...goal,
    milestones,
    done_count: milestones.filter((m) => m.done).length,
    next_milestone: milestones.find((m) => !m.done) ?? null,
  }
}

export function useTickMilestone() {
  return useInstant({
    send: ({ id, done }: { id: number; done: boolean }) =>
      api.patch<Reward & { goal: Goal; milestone: Milestone }>(`/milestones/${id}`, { done }),
    show: ({ id, done }) => [
      ['goal', (goal: GoalPage) => withMilestone(goal, id, done)],
      ['goals', (goals: Goal[]) => goals.map((goal) => withMilestone(goal, id, done))],
      ['dashboard', (data: Dashboard) => ({
        ...data, goals: data.goals.map((goal) => withMilestone(goal, id, done)),
      })],
    ],
    keys: ['goal', 'goals', 'dashboard', 'calendar', 'me', 'unread'],
    done: (result, { id, done }) => {
      if (done) celebrate(result, result.goal, id)
    },
  })
}
