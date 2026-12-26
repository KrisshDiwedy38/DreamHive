import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useMe } from '../api/queries'
import { useFollow } from '../api/social'
import type { PersonCard } from '../api/types'
import { cx } from '../lib/cx'
import { useIsPhone, useLoginGate } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import { Avatar } from './ui'

export function FollowButton({ person, wide, small = true }: { person: PersonCard; wide?: boolean; small?: boolean }) {
  const me = useMe()
  const follow = useFollow()
  const needsLogin = useLoginGate()
  if (person.username === me?.username) return null
  const { is_following: on, username } = person
  return (
    <button
      className={cx(ui.btn, small && ui.small, on && ui.white, wide && ui.wide)} aria-pressed={on}
      onClick={() => needsLogin() || follow.mutate({ username, follow: !on })}
    >
      {on ? 'Following' : 'Follow'}<span className="sr-only"> {person.display_name}</span>
    </button>
  )
}

export function PersonRow({ person, strip }: { person: PersonCard; strip?: ReactNode }) {
  const phone = useIsPhone()
  return (
    <div className={ui.person}>
      <Link to={`/${person.username}`} className={cx(ui.row, ui.grow)}>
        <Avatar person={person} size="m" />
        <div>
          <b>{person.display_name}</b>
          <span className={cx(ui.soft, ui.clamp)}>{person.bio || `@${person.username}`}</span>
          {phone && strip && <div style={{ marginTop: 6 }}>{strip}</div>}
        </div>
      </Link>
      {!phone && strip}
      <FollowButton person={person} />
    </div>
  )
}
