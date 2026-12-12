import { useEffect, useState } from 'react'
import { label, toOsis } from '../ref.js'
import { shareVerse } from '../social.js'

// Post the selected verses to friends' feeds, with an optional thought.
export default function ShareSheet({ shareRef, onClose, onShared }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && (e.stopPropagation(), onClose())
    addEventListener('keydown', onKey, true)
    return () => removeEventListener('keydown', onKey, true)
  })

  const post = async () => {
    setBusy(true)
    setError(null)
    try {
      await shareVerse(toOsis(shareRef), text)
      onShared()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="note-layer" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="note-sheet" role="dialog" aria-modal="true" aria-label={`Share ${label(shareRef)}`}>
        <div className="note-head">
          <div>
            <p className="eyebrow">Share with your friends</p>
            <h2 className="note-title">{label(shareRef)}</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <textarea
          className="note-text share-text"
          value={text}
          autoFocus
          maxLength={2000}
          placeholder="Add a thought (optional)"
          onChange={(e) => setText(e.target.value)}
        />
        {error && <p className="account-error">{error}</p>}
        <div className="note-foot">
          <span className="note-hint">Your friends see it in their feed, in whichever translation they read.</span>
          <button className="selbar-btn primary" onClick={post} disabled={busy}>{busy ? 'Sharing…' : 'Share'}</button>
        </div>
      </div>
    </div>
  )
}
