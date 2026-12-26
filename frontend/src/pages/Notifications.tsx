import { useMutation } from '@tanstack/react-query'
import { Hexagon, Target } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api/client'
import { refresh, usePages, useUser } from '../api/queries'
import type { Notice } from '../api/types'
import { useUnread } from '../components/Layout'
import { Page } from '../components/Page'
import { Avatar, Empty, ShowMore, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { dayIn, timeAgo } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import { showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import s from './Social.module.css'

export function NotificationsPage() {
  const me = useUser()
  const phone = useIsPhone()
  const query = usePages<Notice>(['notifications'], '/notifications')
  const unread = useUnread(true)
  const read = useMutation({
    mutationFn: (body: { all: true } | { ids: number[] }) => api.post('/notifications/read', body),
    onSuccess: () => refresh('notifications', 'unread'),
    onError: showError,
  })
  const isToday = (notice: Notice) => dayIn(me.time_zone, new Date(notice.created_at)) === me.today
  const groups = [
    { title: 'Today', rows: query.rows.filter(isToday) },
    { title: 'Earlier', rows: query.rows.filter((notice) => !isToday(notice)) },
  ].filter(({ rows }) => rows.length)
  const row = (notice: Notice) => <Row key={notice.id} notice={notice} onOpen={() => !notice.read && read.mutate({ ids: [notice.id] })} />
  const readAll = unread > 0 && (
    <button className={cx(!phone && ui.link)} style={phone ? { fontSize: 15, height: 44 } : undefined} disabled={read.isPending} onClick={() => read.mutate({ all: true })}>
      {phone ? 'Mark all read' : 'Mark all as read'}
    </button>
  )
  return (
    <Page title="Notifications" phoneBack={{ to: '/feed', label: 'Feed' }} actions={readAll} backActions={readAll}>
      {waiting(query) ?? (
        <div className={s.notices} style={phone ? { marginTop: 10 } : undefined}>
          {phone ? query.rows.map(row) : groups.map(({ title, rows }) => <section key={title}><h2>{title}</h2>{rows.map(row)}</section>)}
          {!query.rows.length && <Empty pose="sleeping" title="Nothing new" text="When someone replies, likes or follows, it shows up here." />}
          <ShowMore query={query} />
        </div>
      )}
    </Page>
  )
}

const quote = (text: string) => `"${text}"`

/** What a notification says, what it's about, and where it goes. */
function describe(notice: Notice): { icon?: ReactNode; text: ReactNode; about?: string; to: string } {
  const name = <b>{notice.actor?.display_name}</b>
  const post = `/post/${notice.post?.id}`
  switch (notice.type) {
    case 'reply':
      return { text: <>{name} replied to your post</>, about: quote(notice.comment!.text), to: post }
    case 'answer':
      return { text: <>{name} replied to your comment</>, about: quote(notice.comment!.text), to: post }
    case 'like': {
      const others = notice.others ? ` and ${notice.others} ${notice.others === 1 ? 'other' : 'others'}` : ''
      const what = notice.comment ? 'reply' : 'post'
      return { text: <>{name}{others} liked your {what}</>, about: quote((notice.comment ?? notice.post!).text), to: post }
    }
    case 'follow':
      return { text: <>{name} started following you</>, to: `/${notice.actor!.username}` }
    case 'streak':
      return { icon: <Hexagon aria-hidden />, text: `You reached a ${notice.days}-day streak`, to: '/habits' }
    case 'milestone': {
      const { title, goal_id, goal_title, done_count, total_count } = notice.milestone!
      return { icon: <Target aria-hidden />, text: <>Milestone done: <b>{title}</b></>, about: `${goal_title}, ${done_count} of ${total_count}`, to: `/goals/${goal_id}` }
    }
  }
}

function Row({ notice, onOpen }: { notice: Notice; onOpen: () => void }) {
  const phone = useIsPhone()
  const navigate = useNavigate()
  const { icon, text, about, to } = describe(notice)
  const when = <span className={cx(ui.soft, s.when)}>{timeAgo(notice.created_at, phone)}</span>
  return (
    <button
      className={s.notice}
      onClick={() => {
        onOpen()
        navigate(to)
      }}
    >
      {icon ? <span className={cx(ui.av, ui.m, ui.light)}>{icon}</span> : <Avatar person={notice.actor!} size="m" />}
      <div>
        <p>{text}</p>
        {about && <p className={cx(ui.soft, ui.clamp)} style={{ marginTop: 2 }}>{about}</p>}
        {phone && <p style={{ marginTop: 3, lineHeight: 1.2 }}>{when}</p>}
      </div>
      {!phone && when}
      <span className={cx(s.dot, !notice.read && s.unread)}>{!notice.read && <span className="sr-only">Unread</span>}</span>
    </button>
  )
}
