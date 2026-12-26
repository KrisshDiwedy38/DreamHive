import { ArrowLeft, ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cx } from '../lib/cx'
import { useIsPhone } from '../lib/hooks'
import s from '../styles/ui.module.css'
import l from './Layout.module.css'

type Back = { to: string; label: string }

/** The top of a page: the way back, the title, and what you can do there. */
export function Page({ title, heading, sub, back, phoneBack, actions, phoneActions, backActions, bare, children }: {
  title: string
  /** When the big title isn't the page name, or `null` for none. */
  heading?: ReactNode
  sub?: ReactNode
  back?: Back
  /** Phones often have a way back where laptops have the sidebar. */
  phoneBack?: Back
  actions?: ReactNode
  phoneActions?: ReactNode
  /** Phones only, across from the way back. */
  backActions?: ReactNode
  /** Phones only: this page has its own bar at the bottom instead of the tabs. */
  bare?: boolean
  children?: ReactNode
}) {
  const phone = useIsPhone()
  const big = heading === undefined ? title : heading
  const tab = <title>{`${title} · DreamHive`}</title>

  if (phone) {
    const way = phoneBack ?? back
    return (
      <main id="main" className={cx(l.main, bare && l.bare)}>
        {tab}
        {way && (
          <div className={l.phoneBack}>
            <Link to={way.to}><ChevronLeft aria-hidden />{way.label}</Link>
            {backActions}
          </div>
        )}
        {big !== null && (
          <div className={l.head}>
            <div><h1>{big}</h1>{sub && <p className={s.soft}>{sub}</p>}</div>
            {phoneActions && <div className={l.headActions}>{phoneActions}</div>}
          </div>
        )}
        {children}
      </main>
    )
  }
  return (
    <main id="main" className={l.main}>
      {tab}
      {back && <Link to={back.to} className={l.back}><ArrowLeft aria-hidden />{back.label}</Link>}
      {big !== null && (
        <div className={s.head}>
          <div><h1>{big}</h1>{sub && <p className={s.sub}>{sub}</p>}</div>
          {actions && <div className={s.row}>{actions}</div>}
        </div>
      )}
      {children}
    </main>
  )
}

export const BottomBar = ({ children }: { children: ReactNode }) => <div className={l.bottom}>{children}</div>
