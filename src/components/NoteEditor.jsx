import { useEffect, useRef, useState } from 'react'
import { label } from '../ref.js'
import { noteFor, saveNote } from '../marks.js'
import { useAccount } from '../account.js'
import { useMe } from '../social.js'
import Comments from './Comments.jsx'

// A note on a verse or range. Saves as you type; emptying it deletes the note.
export default function NoteEditor({ noteRef, onClose }) {
  const existing = noteFor(noteRef)
  const [text, setText] = useState(existing?.text ?? '')
  const [shared, setShared] = useState(!!existing?.shared)
  const account = useAccount()
  const me = useMe().profile
  // Sharing needs an account with a profile, so friends know who wrote it.
  const canShare = account.status === 'signed-in' && !!me
  const timer = useRef(0)
  const latest = useRef(text)
  latest.current = text
  const latestShared = useRef(shared)
  latestShared.current = shared

  const save = () => {
    clearTimeout(timer.current)
    const now = noteFor(noteRef)
    if (latest.current !== (now?.text ?? '') || (latest.current.trim() && latestShared.current !== !!now?.shared)) {
      saveNote(noteRef, latest.current, latestShared.current)
    }
  }
  const close = () => {
    save()
    onClose()
  }

  // Save on the way out, however the editor closes.
  useEffect(() => () => save(), [])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && (e.stopPropagation(), close())
    addEventListener('keydown', onKey, true)
    return () => removeEventListener('keydown', onKey, true)
  })

  return (
    <div className="note-layer" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="note-sheet" role="dialog" aria-modal="true" aria-label={`Note on ${label(noteRef)}`}>
        <div className="note-head">
          <div>
            <p className="eyebrow">{existing ? 'Your note' : 'New note'}</p>
            <h2 className="note-title">{label(noteRef)}</h2>
          </div>
          <button className="icon-btn" onClick={close} aria-label="Close note">✕</button>
        </div>
        <textarea
          className="note-text"
          value={text}
          autoFocus
          placeholder="What is God showing you here?"
          onChange={(e) => {
            setText(e.target.value)
            clearTimeout(timer.current)
            timer.current = setTimeout(save, 500)
          }}
        />
        {canShare && (
          <label className="note-share">
            <input
              type="checkbox"
              checked={shared}
              onChange={(e) => {
                latestShared.current = e.target.checked
                setShared(e.target.checked)
                save()
              }}
            />
            <span>
              <strong>Friends can see this</strong>
              <span>It shows in their feed, and they can comment on it.</span>
            </span>
          </label>
        )}
        {canShare && existing && (existing.shared || shared) && (
          <div className="note-comments">
            <Comments noteUser={me.id} noteRef={existing.ref} emptyLabel="Comments" />
          </div>
        )}
        <div className="note-foot">
          <span className="note-hint">{account.status === 'signed-in' ? 'Saved and synced as you type' : 'Saved on this device as you type'}</span>
          {existing && (
            <button className="note-delete" onClick={() => { setText(''); latest.current = ''; save(); onClose() }}>
              Delete note
            </button>
          )}
          <button className="selbar-btn primary" onClick={close}>Done</button>
        </div>
      </div>
    </div>
  )
}
