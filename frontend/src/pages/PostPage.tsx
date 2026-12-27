import { useMutation } from '@tanstack/react-query'
import { Heart, Send, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api/client'
import { refresh, useGet, useInstant, useMe, usePages } from '../api/queries'
import type { Answer, Comment, PageOf, Post, Profile } from '../api/types'
import { ConfirmFirst } from '../components/Composer'
import { Page } from '../components/Page'
import { FollowButton } from '../components/People'
import { PostCard, PostMenu } from '../components/PostCard'
import { Avatar, Checkbox, Confirm, Dialog, FormError, isMissing, Menu, ShowMore, TextField, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { plural, timeAgo } from '../lib/format'
import { useIsPhone, useLoginGate } from '../lib/hooks'
import { showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import { NotFoundPage } from './NotFound'
import s from './Social.module.css'
import type { InfiniteData } from '@tanstack/react-query'

const firstName = (name: string) => name.trim().split(/\s+/)[0]

export function PostPage() {
  const id = Number(useParams().id)
  const me = useMe()
  const phone = useIsPhone()
  const query = useGet<Post>(['post', id], `/posts/${id}`)
  const comments = usePages<Comment>(['comments', id], `/posts/${id}/comments`, query.isSuccess)
  const [answerTo, setAnswerTo] = useState<Answer | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const back = me ? { to: '/feed', label: 'Feed' } : undefined

  if (isMissing(query.error)) return <NotFoundPage />
  const wait = waiting(query)
  if (wait) return <Page title="Post" heading={null} back={back}>{wait}</Page>
  const post = query.data!

  const answer = (comment: Answer) => {
    setAnswerTo(comment)
    input.current?.focus()
  }
  const form = <ReplyForm key={id} post={post} answerTo={answerTo} onAnswerTo={setAnswerTo} input={input} />
  const title = `${post.author.display_name}'s post`
  const main = (
    <>
      <h1 className="sr-only">{title}</h1>
      <PostCard post={post} look="page" />
      {!phone && form}
      {comments.rows.map((comment) => (
        <div key={comment.id}>
          <CommentRow comment={comment} onAnswer={answer} />
          {comment.answers.map((one) => <CommentRow key={one.id} comment={one} onAnswer={answer} />)}
        </div>
      ))}
      <ShowMore query={comments} />
    </>
  )
  if (phone) {
    const menu = <PostMenu post={post} own={post.author.username === me?.username} />
    return <Page title={title} heading={null} back={back} backActions={menu} bare>{main}{form}</Page>
  }
  return (
    <Page title={title} heading={null} back={back}>
      <div className={ui.two} style={{ marginTop: -4 }}>
        <div>{main}</div>
        <aside className={ui.stack}><AuthorCard username={post.author.username} />{post.goal && <GoalCard goal={post.goal} />}</aside>
      </div>
    </Page>
  )
}

function AuthorCard({ username }: { username: string }) {
  const { data: person } = useGet<Profile>(['person', username], `/u/${username}`)
  if (!person) return null
  return (
    <section className={ui.panel}>
      <Link to={`/${username}`} className={ui.row}>
        <Avatar person={person} size="m" />
        <div><b>{person.display_name}</b><div className={ui.soft}>@{username}</div></div>
      </Link>
      {person.bio && <p style={{ marginTop: 14 }}>{person.bio}</p>}
      {!person.is_me && <div style={{ marginTop: 16 }}><FollowButton person={person} wide small={false} /></div>}
    </section>
  )
}

function GoalCard({ goal }: { goal: NonNullable<Post['goal']> }) {
  return (
    <section>
      <h2>This goal</h2>
      <p style={{ fontWeight: 600, marginTop: 12 }}><Link to={`/goals/${goal.id}`}>{goal.title}</Link></p>
      <ul>
        {goal.milestones.map((milestone) => (
          <li key={milestone.id} className={cx(ui.line, milestone.done && ui.done)}>
            <Checkbox checked={milestone.done} label={milestone.title} /><span className={ui.lineText}>{milestone.title}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ReplyForm({ post, answerTo, onAnswerTo, input }: {
  post: Post; answerTo: Answer | null; onAnswerTo: (comment: Answer | null) => void
  input: React.RefObject<HTMLInputElement | null>
}) {
  const me = useMe()
  const phone = useIsPhone()
  const needsLogin = useLoginGate()
  const [text, setText] = useState('')
  const send = useMutation({
    mutationFn: () => api.post(`/posts/${post.id}/comments`, { text, answer_to: answerTo?.id }),
    onSuccess: () => {
      setText('')
      onAnswerTo(null)
      void refresh('comments', 'post', 'feed', 'person-posts')
    },
  })
  const label = `Reply to ${firstName((answerTo ?? post).author.display_name)}`
  return (
    <div className={cx(phone && s.replyBar)}>
      {answerTo && phone && <Answering name={answerTo.author.display_name} onCancel={() => onAnswerTo(null)} />}
      <form
        className={s.reply}
        onSubmit={(event) => {
          event.preventDefault()
          if (!needsLogin() && text.trim() && !send.isPending) send.mutate()
        }}
      >
        {!phone && me && <Avatar person={me} />}
        <input
          ref={input} className={cx(ui.input, s.input)} value={text} maxLength={500} placeholder={label} aria-label={label}
          disabled={me ? !me.email_confirmed : false} onFocus={() => !me && needsLogin()} onChange={(e) => setText(e.target.value)}
        />
        <button className={cx(ui.btn, ui.tall, s.send)} disabled={send.isPending || Boolean(me && !text.trim())} aria-label="Reply">
          {phone ? <Send aria-hidden /> : 'Reply'}
        </button>
      </form>
      {answerTo && !phone && <Answering name={answerTo.author.display_name} onCancel={() => onAnswerTo(null)} />}
      {me && !me.email_confirmed && <ConfirmFirst />}
      <FormError error={send.error} />
    </div>
  )
}

const Answering = ({ name, onCancel }: { name: string; onCancel: () => void }) => (
  <div className={s.answering}>
    Answering {name}<button type="button" className={cx(ui.tap, ui.row)} aria-label="Reply to the post instead" onClick={onCancel}><X aria-hidden /></button>
  </div>
)

type CommentPages = InfiniteData<PageOf<Comment>>

function useLikeComment() {
  return useInstant({
    send: ({ id, liked }: { id: number; liked: boolean }) =>
      liked ? api.put(`/comments/${id}/like`) : api.delete(`/comments/${id}/like`),
    show: ({ id, liked }) => {
      const like = <T extends Answer>(one: T): T =>
        one.id !== id || one.liked === liked ? one : { ...one, liked, like_count: one.like_count + (liked ? 1 : -1) }
      return [['comments', (data: CommentPages) => ({
        ...data,
        pages: data.pages.map((page) => ({
          ...page, results: page.results.map((comment) => ({ ...like(comment), answers: comment.answers.map(like) })),
        })),
      })]]
    },
    keys: ['comments'],
  })
}

function CommentRow({ comment, onAnswer }: { comment: Comment | Answer; onAnswer: (comment: Answer) => void }) {
  const me = useMe()
  const phone = useIsPhone()
  const like = useLikeComment()
  const needsLogin = useLoginGate()
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null)
  const { author } = comment
  const mine = author.username === me?.username
  const answers = 'answers' in comment ? comment.answers.length : 0
  const remove = useMutation({
    mutationFn: () => api.delete(`/comments/${comment.id}`),
    onSuccess: () => {
      setOpen(null)
      void refresh('comments', 'post', 'feed', 'person-posts')
    },
    onError: showError,
  })
  return (
    <div className={cx(s.comment, comment.parent !== null && s.answer)}>
      <Link to={`/${author.username}`} tabIndex={-1} aria-hidden="true"><Avatar person={author} /></Link>
      <div className={ui.grow}>
        <Link to={`/${author.username}`}><b style={{ fontSize: 15 }}>{author.display_name}</b></Link>{' '}
        <time className={ui.soft} dateTime={comment.created_at}>{timeAgo(comment.created_at, !phone)}</time>
        <p>{comment.text}</p>
        <div className={s.commentActs}>
          <button
            aria-pressed={comment.liked} aria-label={`Like, ${plural(comment.like_count, 'like')}`} className={cx(comment.liked && s.liked)}
            onClick={() => needsLogin() || like.mutate({ id: comment.id, liked: !comment.liked })}
          >
            <Heart aria-hidden />{comment.like_count}
          </button>
          <button onClick={() => needsLogin() || onAnswer(comment)}>Reply</button>
          {comment.can_delete && (
            <Menu
              label="More for this reply"
              items={[
                ...(mine ? [{ label: 'Edit', onClick: () => setOpen('edit') }] : []),
                { label: 'Delete', onClick: () => setOpen('delete') },
              ]}
            />
          )}
        </div>
      </div>
      {open === 'edit' && <EditComment comment={comment} onClose={() => setOpen(null)} />}
      {open === 'delete' && (
        <Confirm
          title="Delete this reply?" text={answers ? `The ${plural(answers, 'answer')} under it will be deleted too.` : "You can't get it back."}
          action="Delete reply" busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}

function EditComment({ comment, onClose }: { comment: Answer; onClose: () => void }) {
  const [text, setText] = useState(comment.text)
  const save = useMutation({
    mutationFn: () => api.patch(`/comments/${comment.id}`, { text }),
    onSuccess: () => {
      onClose()
      void refresh('comments')
    },
  })
  return (
    <Dialog title="Edit reply" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <TextField label="Text" value={text} maxLength={500} required autoFocus onChange={(e) => setText(e.target.value)} />
        <FormError error={save.error} />
        <div className={ui.actions}><button className={cx(ui.btn, ui.big)} disabled={save.isPending || !text.trim()}>Save</button></div>
      </form>
    </Dialog>
  )
}
