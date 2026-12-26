import { Link, useRouteError } from 'react-router'
import { useMe } from '../api/queries'
import { Page } from '../components/Page'
import { Empty } from '../components/ui'
import ui from '../styles/ui.module.css'

export function NotFoundPage() {
  const me = useMe()
  return (
    <Page title="Page not found" heading={null}>
      <Empty pose="puzzled" title="We couldn't find that" text="The link may be old, or it's private." height={220}>
        <Link to={me ? '/dashboard' : '/signup'} className={ui.btn}>{me ? 'Go to your dashboard' : 'Join DreamHive'}</Link>
      </Empty>
    </Page>
  )
}

/** When our own code breaks. Loading problems have their own message on the page. */
export function CrashPage() {
  console.error(useRouteError())
  return (
    <main>
      <title>Something broke · DreamHive</title>
      <Empty pose="tangled" title="Something got tangled" text="It's our fault, not yours. Loading the page again usually helps." height={220}>
        <button className={ui.btn} onClick={() => location.reload()}>Try again</button>
      </Empty>
    </main>
  )
}
