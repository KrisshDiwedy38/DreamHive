import { Search, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useGet, usePages } from '../api/queries'
import type { Goal, Person, SearchResult } from '../api/types'
import { GoalCells, HexRow } from '../components/Hex'
import { Page } from '../components/Page'
import { PersonRow } from '../components/People'
import { Empty, ShowMore, TryAgain, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { plural } from '../lib/format'
import { useIsPhone, useSettled } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import { Suggested } from './Feed'
import s from './Social.module.css'

export function ExplorePage() {
  const phone = useIsPhone()
  // In the address, so going back from a profile keeps the search.
  const [params, setParams] = useSearchParams()
  const [typed, setTyped] = useState(params.get('q') ?? '')
  const text = useSettled(typed.trim(), 300)
  const ready = text.length >= 2
  const search = usePages<SearchResult>(['search', text], `/search?type=people&q=${encodeURIComponent(text)}`, ready)
  const change = (value: string) => {
    setTyped(value)
    setParams(value.trim() ? { q: value } : {}, { replace: true })
  }

  const box = (
    <div className={s.search} role="search">
      <Search aria-hidden />
      <input type="search" value={typed} maxLength={50} placeholder="Search for people" aria-label="Search for people" autoFocus={!phone} onChange={(e) => change(e.target.value)} />
      {typed && <button className={cx(ui.icon, s.clear)} aria-label="Clear" onClick={() => change('')}><X aria-hidden /></button>}
    </div>
  )
  const results = !ready
    ? <><Empty pose="searching" title="Find people who build things" text="Search by name, username or what they're working on." height={160} />{phone && <Suggested />}</>
    : waiting(search) ?? (
      <>
        {search.rows.map((person) => (
          <PersonRow
            key={person.username} person={person}
            strip={<HexRow levels={person.week.map((day) => day.level)} r={phone ? 10 : 11} label={`Did a habit on ${plural(person.week.filter((day) => day.done).length, 'day')} this week`} />}
          />
        ))}
        {!search.rows.length && <Empty pose="puzzled" title="Nobody found" text={`Nothing matches "${text}". Try a shorter word.`} />}
        <ShowMore query={search} />
      </>
    )
  const tabs = ready && <div className={ui.tabs}><span className={ui.on}>People</span></div>
  if (phone) return <Page title="Explore" heading={null}><h1 className="sr-only">Explore</h1>{box}{tabs}{results}<SharedGoals /></Page>
  return (
    <Page title="Explore">
      {box}{tabs}
      <div className={ui.two} style={{ marginTop: ready ? 12 : 32 }}>
        <div>{results}</div>
        <aside><SharedGoals /></aside>
      </div>
    </Page>
  )
}

function SharedGoals() {
  const query = useGet<(Goal & { owner: Person })[]>(['explore-goals'], '/explore/goals')
  const { data } = query
  if (query.isError && !data) return <TryAgain what="the goals people share" retry={() => void query.refetch()} />
  if (!data?.length) return null
  return (
    <section className={s.pad}>
      <h2>Goals people share</h2>
      {data.map((goal) => (
        <Link key={goal.id} to={`/goals/${goal.id}`} className={s.shared}>
          <b className={ui.clamp}>{goal.title}</b><span className={ui.soft}>{goal.owner.display_name}</span>
          <div><GoalCells goal={goal} r={10} /></div>
        </Link>
      ))}
    </section>
  )
}
