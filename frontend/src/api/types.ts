/** The shapes the API sends. Dates are 'YYYY-MM-DD', times are ISO strings. */

export type Section = 'goals' | 'habits' | 'calendar' | 'todos'
export type Setting = 'public' | 'only_me'
export type Visibility = 'follow' | Setting
export type Theme = 'device' | 'light' | 'dark'

export type LevelInfo = {
  level: number
  xp_total: number
  xp_in_level: number
  xp_for_next_level: number
}

export type Me = LevelInfo & {
  username: string
  email: string
  email_confirmed: boolean
  display_name: string
  bio: string
  photo: string | null
  link: string
  theme: Theme
  time_zone: string
  onboarding_done: boolean
  today: string
  privacy: Record<Section, Setting>
}

export type Person = { username: string; display_name: string; photo: string | null }
export type PersonCard = Person & { bio: string; is_following: boolean }
export type SearchResult = PersonCard & { week: Day[] }
export type Profile = PersonCard & {
  link: string
  level: number
  follower_count: number
  following_count: number
  post_count: number
  is_me: boolean
}

export type Day = { date: string; level: number; done: number; total: number }

export type Habit = {
  id: number
  name: string
  times_per_week: number
  visibility: Visibility
  position: number
  archived: boolean
  created_on: string
  streak: { type: 'days' | 'week'; count: number }
  done_today: boolean
  days?: string[]
}
export type HabitList = { habits: Habit[]; streak: number; days: Day[]; today: string }

export type Milestone = {
  id: number
  title: string
  position: number
  due_date: string | null
  done: boolean
  done_at: string | null
}

export type Goal = {
  id: number
  title: string
  why: string
  due_date: string | null
  /** Only on your own goals. */
  visibility?: Visibility
  done: boolean
  completed_at: string | null
  done_count: number
  total_count: number
  next_milestone: Milestone | null
  milestones: Milestone[]
}
export type GoalPage = Goal & {
  owner: Person
  todos: (Todo | PublicTodo)[]
  boards: { id: number; title: string }[]
  events: CalendarEvent[]
}
export type Activity = { weeks: { week: string; count: number }[]; total: number }

export type PublicTodo = { id: number; title: string; due_date: string | null; done: boolean }
export type Todo = PublicTodo & {
  goal: number | null
  goal_title: string | null
  position: number
  section: 'today' | 'coming_up' | 'no_date' | 'done'
}

/** Comes back when something is ticked. */
export type Reward = {
  xp_earned?: number
  level?: number
  level_up?: boolean
  goal_finished?: boolean
}

export type CalendarEvent = {
  id: number
  title: string
  all_day: boolean
  start_at: string | null
  end_at: string | null
  start_date: string | null
  end_date: string | null
  first_day: string
  last_day: string
  /** These two are only on your own events. */
  goal?: number | null
  visibility?: Visibility
}
export type Due = {
  kind: 'milestone' | 'todo' | 'card'
  id: number
  title: string
  date: string
  goal: number | null
  board: number | null
}
export type CalendarRange = { events: CalendarEvent[]; due: Due[] }

export type Post = {
  id: number
  author: Person
  text: string
  photo: string | null
  goal: {
    id: number
    title: string
    milestone_id: number
    milestones: { id: number; title: string; done: boolean }[]
  } | null
  visibility: Setting
  like_count: number
  comment_count: number
  liked: boolean
  created_at: string
}

export type Answer = {
  id: number
  author: Person
  parent: number | null
  text: string
  like_count: number
  liked: boolean
  can_delete: boolean
  created_at: string
}
export type Comment = Answer & { answers: Answer[] }

export type Notice = {
  id: number
  type: 'reply' | 'answer' | 'follow' | 'like' | 'streak' | 'milestone'
  actor: Person | null
  read: boolean
  created_at: string
  post?: { id: number; text: string }
  comment?: { id: number; text: string }
  others?: number
  days?: number
  milestone?: {
    title: string
    goal_id: number
    goal_title: string
    done_count: number
    total_count: number
  }
}

export type Card = {
  id: number
  column: number
  title: string
  notes: string
  position: number
  due_date: string | null
  done_at: string | null
}
export type Column = { id: number; title: string; position: number; is_done: boolean; cards: Card[] }
export type BoardInfo = { id: number; title: string; goal: number | null; goal_title: string | null }
export type BoardRow = BoardInfo & { card_count: number; done_count: number }
export type Board = BoardInfo & { columns: Column[] }

export type Entry = { date: string; text: string; version: number }
export type EntryPreview = { date: string; preview: string }

export type Dashboard = LevelInfo & {
  today: string
  streak: number
  habits: Habit[]
  days: Day[]
  goals: Goal[]
  events: CalendarEvent[]
  todos: Todo[]
  posts: Post[]
}

export type PageOf<T> = { results: T[]; next: string | null }
