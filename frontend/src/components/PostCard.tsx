import { useMutation } from '@tanstack/react-query'
import { Heart, MessageCircle, Share } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api } from '../api/client'
import { refresh, useMe } from '../api/queries'
import { useLikePost } from '../api/social'
import type { Post, Setting } from '../api/types'
import { cx } from '../lib/cx'
import { plural, timeAgo } from '../lib/format'
import { useIsPhone, useLoginGate } from '../lib/hooks'
import { showError, showToast } from '../lib/ui'
import ui from '../styles/ui.module.css'
import { HexRow } from './Hex'
import s from './PostCard.module.css'
import { Avatar, Confirm, Dialog, FormError, Menu, SelectField, TextField, VisTag } from './ui'

export async function copyLink(path: string) {
  try {
    await navigator.clipboard.writeText(location.origin + path)
    showToast('Link copied')
  } catch {
    showToast(location.origin + path) // The browser said no, so at least show it.
  }
}

/** A post in the feed, on its own page, or small on the dashboard. */
export function PostCard({ post, look = 'feed' }: { post: Post; look?: 'feed' | 'page' | 'panel' }) {
  const me = useMe()
  const phone = useIsPhone()
  const like = useLikePost()
  const needsLogin = useLoginGate()
  const { author } = post
  const own = author.username === me?.username
  const link = `/post/${post.id}`
  const words = look === 'page' && !phone
  const small = look === 'panel'

  return (
    <article className={cx(small ? s.small : s.post, look === 'page' && s.page)}>
      <div className={s.who}>
        <Link to={`/${author.username}`} tabIndex={-1} aria-hidden="true"><Avatar person={author} size={small ? undefined : 'm'} /></Link>
        <div>
          <Link to={`/${author.username}`} className={ui.tap}><b>{author.display_name}</b></Link>
          <span className={ui.soft}><time dateTime={post.created_at}>{timeAgo(post.created_at)}</time></span>
        </div>
        {!small && (own || look === 'page') && (
          <div className={ui.row}>
            {own && post.visibility === 'only_me' && <VisTag isPublic={false} />}
            {/* On phones a post's own page has these dots at the top. */}
            {!(phone && look === 'page') && <PostMenu post={post} own={own} />}
          </div>
        )}
      </div>
      <p className={s.text}>{look === 'page' ? post.text : <Link to={link}>{post.text}</Link>}</p>
      {post.photo && !small && <img className={s.photo} src={post.photo} alt={`Photo from ${author.display_name}`} loading={look === 'page' ? undefined : 'lazy'} />}
      {post.goal && !small && <GoalStrip goal={post.goal} r={phone ? 40 : look === 'page' ? 38 : 26} />}
      <div className={s.acts}>
        <button
          aria-pressed={post.liked} aria-label={`Like, ${plural(post.like_count, 'like')}`} className={cx(post.liked && s.liked)}
          onClick={() => needsLogin() || like.mutate({ post, liked: !post.liked })}
        >
          <Heart aria-hidden />{words ? plural(post.like_count, 'like') : post.like_count}
        </button>
        <Link to={link} aria-label={plural(post.comment_count, 'reply', 'replies')}>
          <MessageCircle aria-hidden />{words ? plural(post.comment_count, 'reply', 'replies') : post.comment_count}
        </Link>
        {!small && <button aria-label="Share" onClick={() => copyLink(link)}><Share aria-hidden />{!phone && 'Share'}</button>}
      </div>
    </article>
  )
}

function GoalStrip({ goal, r }: { goal: NonNullable<Post['goal']>; r: number }) {
  const at = goal.milestones.findIndex((milestone) => milestone.id === goal.milestone_id)
  const milestone = goal.milestones[at]
  const phone = useIsPhone()
  const fits = phone ? 4 : 6
  return (
    <Link to={`/goals/${goal.id}`} className={s.goal}>
      <HexRow levels={goal.milestones.map((m) => (m.done ? 3 : 0))} r={goal.milestones.length > fits ? 16 : r} outlined={at} perRow={8} fit />
      <div>
        <b className={ui.clamp}>{goal.title}</b>
        <div className={ui.soft}>Milestone {at + 1} of {goal.milestones.length}{milestone.done && ' done'}</div>
      </div>
    </Link>
  )
}

export function PostMenu({ post, own }: { post: Post; own: boolean }) {
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const remove = useMutation({
    mutationFn: () => api.delete(`/posts/${post.id}`),
    onSuccess: () => {
      setOpen(null)
      if (pathname.startsWith('/post/')) navigate('/feed', { replace: true })
      void refresh('feed', 'person', 'person-posts', 'dashboard', 'unread', 'notifications')
    },
    onError: showError,
  })
  return (
    <>
      <Menu
        label="More for this post"
        items={[
          { label: 'Copy link', onClick: () => copyLink(`/post/${post.id}`) },
          ...(own ? [
            { label: 'Edit', onClick: () => setOpen('edit') },
            { label: 'Delete', onClick: () => setOpen('delete') },
          ] : []),
        ]}
      />
      {open === 'edit' && <EditPost post={post} onClose={() => setOpen(null)} />}
      {open === 'delete' && (
        <Confirm
          title="Delete this post?" text="Its replies and likes go too." action="Delete post"
          busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}

function EditPost({ post, onClose }: { post: Post; onClose: () => void }) {
  const [text, setText] = useState(post.text)
  const [visibility, setVisibility] = useState(post.visibility)
  const save = useMutation({
    mutationFn: () => api.patch(`/posts/${post.id}`, { text, visibility }),
    onSuccess: () => {
      onClose()
      void refresh('post', 'feed', 'person', 'person-posts', 'dashboard')
    },
  })
  return (
    <Dialog title="Edit post" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <TextField label="Text" rows={5} value={text} maxLength={1000} required autoFocus onChange={(e) => setText(e.target.value)} />
        <SelectField label="Who can see this" value={visibility} onChange={(e) => setVisibility(e.target.value as Setting)}>
          <option value="public">Public</option>
          <option value="only_me">Only you</option>
        </SelectField>
        <FormError error={save.error} />
        <div className={ui.actions}><button className={cx(ui.btn, ui.big)} disabled={save.isPending || !text.trim()}>Save</button></div>
      </form>
    </Dialog>
  )
}
