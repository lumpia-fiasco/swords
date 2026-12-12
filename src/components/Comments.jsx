import { useEffect, useState } from 'react'
import { addComment, deleteComment, loadComments, timeAgo, useMe } from '../social.js'

// The comment thread under a shared note. Collapsed to a count until opened.
export default function Comments({ noteUser, noteRef, count = 0, startOpen = false, emptyLabel = 'Comment' }) {
  const me = useMe().profile
  const [open, setOpen] = useState(startOpen)
  const [list, setList] = useState(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const refresh = () =>
    loadComments(noteUser, noteRef)
      .then(setList)
      .catch((e) => setError(e.message))

  useEffect(() => {
    if (open) refresh()
  }, [open, noteUser, noteRef])

  const shown = list?.length ?? count
  if (!open) {
    return (
      <button className="comments-toggle" onClick={() => setOpen(true)}>
        {shown ? `${shown} comment${shown === 1 ? '' : 's'}` : emptyLabel}
      </button>
    )
  }

  const post = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    setError(null)
    try {
      await addComment(noteUser, noteRef, text)
      setText('')
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id) => {
    try {
      await deleteComment(id)
      setList((l) => l.filter((c) => c.id !== id))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="comments">
      {list === null && !error && <p className="muted small">Loading comments…</p>}
      {list?.length > 0 && (
        <ul className="comment-list">
          {list.map((c) => (
            <li key={c.id} className="comment">
              <p className="comment-head">
                <strong>{c.author.display_name}</strong>
                <span>{timeAgo(c.time)}</span>
                {(c.author.id === me?.id || noteUser === me?.id) && (
                  <button className="comment-delete" onClick={() => remove(c.id)} aria-label={`Delete comment from ${c.author.display_name}`}>
                    Delete
                  </button>
                )}
              </p>
              <p className="comment-body">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
      {me && (
        <form className="comment-form" onSubmit={post}>
          <textarea
            rows={1}
            maxLength={2000}
            placeholder="Write a comment…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Write a comment"
            onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && post(e)}
          />
          <button className="selbar-btn primary" disabled={busy || !text.trim()}>{busy ? 'Posting…' : 'Post'}</button>
        </form>
      )}
      {error && <p className="account-error">{error}</p>}
    </div>
  )
}
