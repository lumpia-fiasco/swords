import { useRef, useState } from 'react'
import { allMarks, exportMarks, importMarks, useMarks } from '../marks.js'
import { parseOsis } from '../ref.js'
import VerseCard from './VerseCard.jsx'
import { usePassages } from '../usePassages.js'
import AccountBox from './AccountBox.jsx'
import { useAccount } from '../account.js'

const FILTERS = [
  ['all', 'All'],
  ['note', 'Notes'],
  ['highlight', 'Highlights'],
]

// Everything highlighted or noted on this device, in Bible order.
export default function NotesPanel({ onOpen }) {
  const marks = useMarks()
  const account = useAccount()
  const [filter, setFilter] = useState('all')
  const [message, setMessage] = useState(null)
  const fileRef = useRef(null)
  const items = allMarks(marks).filter((m) => filter === 'all' || m.kind === filter)
  const { map } = usePassages([...new Set(items.map((m) => m.ref))])

  const download = () => {
    const blob = new Blob([exportMarks()], { type: 'application/json' })
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `mantles-notes-${new Date().toISOString().slice(0, 10)}.json`,
    })
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const restore = async (file) => {
    try {
      const added = importMarks(await file.text())
      setMessage(`Restored ${added.notes} note${added.notes === 1 ? '' : 's'} and ${added.highlights} highlighted verse${added.highlights === 1 ? '' : 's'}.`)
    } catch (e) {
      setMessage(e instanceof SyntaxError ? 'That file isn’t a Mantles backup.' : e.message)
    }
  }

  const total = marks.notes.length + Object.keys(marks.highlights).length
  return (
    <div className="notes">
      <h2 className="panel-title">Your notes</h2>
      <AccountBox />
      {account.status !== 'signed-in' && (
        <p className="panel-intro">
          Highlights and notes are saved on this device. Export a backup now and then. On iPhone, add Mantles to your home
          screen so Safari doesn’t clear them after a week away.
        </p>
      )}
      <div className="notes-tools">
        <button className="chip" onClick={download} disabled={!total}>Export backup</button>
        <button className="chip" onClick={() => fileRef.current?.click()}>Import backup</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = '' }}
        />
      </div>
      {message && <p className="notes-message">{message}</p>}

      {total === 0 ? (
        <p className="muted notes-empty">
          Nothing yet. Tap a verse, then choose a color to highlight it or <strong>Note</strong> to write about it.
        </p>
      ) : (
        <>
          <div className="chips notes-filter">
            {FILTERS.map(([id, name]) => (
              <button key={id} className={`chip ${filter === id ? 'on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {name}
              </button>
            ))}
          </div>
          <ul className="cards">
            {items.map((m) => (
              <VerseCard
                key={m.kind + m.ref}
                osis={m.ref}
                verses={map.get(m.ref)}
                onOpen={() => onOpen(parseOsis(m.ref))}
                highlight={m.color}
                note={m.kind === 'note' ? m.text : null}
                meta={<span className="mark-kind">{m.kind === 'note' ? (m.shared ? 'Note · Friends' : 'Note') : 'Highlight'}</span>}
              />
            ))}
          </ul>
          {items.length === 0 && <p className="muted">None of these yet.</p>}
        </>
      )}
    </div>
  )
}
