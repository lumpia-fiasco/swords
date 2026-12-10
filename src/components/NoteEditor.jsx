import { useEffect, useRef, useState } from 'react'
import { label } from '../ref.js'
import { noteFor, saveNote } from '../marks.js'

// A note on a verse or range. Saves as you type; emptying it deletes the note.
export default function NoteEditor({ noteRef, onClose }) {
  const existing = noteFor(noteRef)
  const [text, setText] = useState(existing?.text ?? '')
  const timer = useRef(0)
  const latest = useRef(text)
  latest.current = text

  const save = () => {
    clearTimeout(timer.current)
    if (latest.current !== (noteFor(noteRef)?.text ?? '')) saveNote(noteRef, latest.current)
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
        <div className="note-foot">
          <span className="note-hint">Saved on this device as you type</span>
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
