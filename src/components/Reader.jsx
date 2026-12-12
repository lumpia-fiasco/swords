import { Fragment, useEffect, useRef, useState } from 'react'
import { getChapter } from '../text.js'
import { versesWithRefs } from '../xref.js'
import { chapterNames, linkNames } from '../names.js'
import { linkNumbers } from '../numbers.js'
import { bookById, BOOKS } from '../books.js'
import { containsVerse, label, parseOsis } from '../ref.js'
import { ENOCH_NOTE } from '../enoch.js'
import { VERSIONS, useVersion } from '../version.js'
import { saveLastRead } from '../lastRead.js'
import { COLORS, useMarks, setHighlight } from '../marks.js'
import NoteEditor from './NoteEditor.jsx'
import ShareSheet from './ShareSheet.jsx'
import { useAccount } from '../account.js'
import { useMe } from '../social.js'

// Plain text of one verse's HTML pieces (footnote markers and tags removed).
function verseText(pieces) {
  const div = document.createElement('div')
  div.innerHTML = pieces.join(' ')
  div.querySelectorAll('.fn').forEach((el) => el.remove())
  return div.textContent.replace(/\s+/g, ' ').trim()
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text })
    document.body.append(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

function neighbor(book, chapter, dir) {
  const b = bookById[book]
  if (dir > 0 && chapter < b.chapters) return { book, chapter: chapter + 1 }
  if (dir < 0 && chapter > 1) return { book, chapter: chapter - 1 }
  // Page across books only within the canon (or only within the same extra writing).
  const shelf = BOOKS.filter((x) => (x.testament === 'EXTRA') === (b.testament === 'EXTRA'))
  const i = shelf.findIndex((x) => x.id === book) + dir
  if (i < 0 || i >= shelf.length || b.testament === 'EXTRA') return null
  return { book: shelf[i].id, chapter: dir > 0 ? 1 : shelf[i].chapters }
}

export default function Reader({ focus, onSelectVerse, onNavigate, onName, onNumber }) {
  const version = useVersion()
  const marks = useMarks()
  // The ref whose note is open in the editor.
  const [noteRef, setNoteRef] = useState(null)
  // The ref being posted to friends' feeds, and whether posting is possible (signed in with a profile).
  const [shareRef, setShareRef] = useState(null)
  const [shared, setShared] = useState(false)
  const account = useAccount()
  const me = useMe()
  const canShare = account.status === 'signed-in' && !!me.profile
  const { book, chapter } = focus
  const [state, setState] = useState({ status: 'loading', blocks: [] })
  const [hasRefs, setHasRefs] = useState(new Set())
  const [names, setNames] = useState(new Map())
  const scrollRef = useRef(null)
  // Verses selected for copying: { anchor, from, to } within this chapter.
  const [range, setRange] = useState(null)
  const [extending, setExtending] = useState(false)
  const [copied, setCopied] = useState(false)
  // The opened-from-link highlight goes away once the selection is toggled off.
  const [focusDismissed, setFocusDismissed] = useState(false)
  // Bumped by "Try again" to re-request a chapter that failed to load.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, status: 'loading' }))
    getChapter(book, chapter, version)
      .then((blocks) => live && setState({ status: 'ready', blocks }))
      .catch((e) => live && setState({ status: 'error', blocks: [], error: e.message }))
    versesWithRefs(book, chapter).then((s) => live && setHasRefs(s))
    setNames(new Map())
    chapterNames(book, chapter).then((n) => live && setNames(n)).catch(() => {})
    return () => { live = false }
  }, [book, chapter, attempt, version])

  // A verse (or range) opened by link or lookup starts out selected.
  useEffect(() => {
    setExtending(false)
    setFocusDismissed(false)
    setRange(focus.verse ? { anchor: focus.verse, from: focus.verse, to: focus.endVerse ?? focus.verse } : null)
  }, [focus])

  useEffect(() => {
    if (!range) return
    const onKey = (e) => e.key === 'Escape' && clearSelection()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [range])

  const clearSelection = () => {
    setRange(null)
    setExtending(false)
    setFocusDismissed(true)
    onSelectVerse(null)
  }

  const pick = (v, extend) => {
    // Tapping an already-selected verse clears the selection (a toggle).
    if (!extend && range && v >= range.from && v <= range.to) return clearSelection()
    if (extend && range) {
      setRange({ anchor: range.anchor, from: Math.min(range.anchor, v), to: Math.max(range.anchor, v) })
      setExtending(false)
      return
    }
    setRange({ anchor: v, from: v, to: v })
    onSelectVerse({ book, chapter, verse: v })
  }

  const copy = async () => {
    const pieces = new Map()
    for (const b of state.blocks) {
      for (const seg of b.type === 'para' ? b.segs : b.type === 'line' ? [b] : []) {
        if (seg.verse >= range.from && seg.verse <= range.to) pieces.set(seg.verse, [...(pieces.get(seg.verse) ?? []), seg.html])
      }
    }
    const verses = [...pieces].sort((a, b) => a[0] - b[0])
    const ref = label({ book, chapter, verse: range.from, endVerse: range.to > range.from ? range.to : undefined })
    const body = verses.length === 1 ? verseText(verses[0][1]) : verses.map(([v, p]) => `${v} ${verseText(p)}`).join(' ')
    await writeClipboard(`${body}\n— ${ref} (${bookById[book].translation ?? version})`)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  // Bring the focused verse into view, return to a saved reading position, or start at the top.
  useEffect(() => {
    if (state.status !== 'ready') return
    const box = scrollRef.current
    const el = focus.verse && box?.querySelector(`[data-v="${focus.verse}"]`)
    const resume = !el && focus.scrollTo > 1 && box?.querySelector(`[data-v="${focus.scrollTo}"]`)
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    else if (resume) box.scrollTo({ top: resume.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 24 })
    else box?.scrollTo({ top: 0 })
    saveLastRead(book, chapter, focus.verse ?? focus.scrollTo ?? 1)
  }, [state, focus])

  // Remember the verse at the top of the screen as the reader scrolls.
  const saveTimer = useRef(0)
  const onScroll = () => {
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const box = scrollRef.current
      if (!box || state.status !== 'ready') return
      const top = box.getBoundingClientRect().top + 8
      const first = [...box.querySelectorAll('[data-v]')].find((v) => v.getBoundingClientRect().bottom > top)
      if (first) saveLastRead(book, chapter, +first.dataset.v)
    }, 300)
  }

  const prev = neighbor(book, chapter, -1)
  const next = neighbor(book, chapter, 1)

  // Swipe the text left for the next chapter, right for the previous one.
  const pageRef = useRef(null)
  const swipeTo = useRef({ prev, next, onNavigate })
  swipeTo.current = { prev, next, onNavigate }
  useEffect(() => {
    const box = scrollRef.current
    const page = pageRef.current
    if (!box || !page) return
    const EDGE = 24 // the iPhone uses edge swipes for back/forward
    let start = null
    let axis = null
    let dx = 0

    const reset = (animate) => {
      page.style.transition = animate ? 'translate 0.25s var(--panel-ease), opacity 0.25s' : 'none'
      page.style.translate = ''
      page.style.opacity = ''
    }
    const onStart = (e) => {
      const t = e.touches[0]
      if (e.touches.length !== 1 || t.clientX < EDGE || t.clientX > innerWidth - EDGE) return
      // The selection bar and note editor live inside the reader; drags there aren't page turns.
      if (e.target.closest?.('.selbar, .note-layer')) return
      start = { x: t.clientX, y: t.clientY, time: performance.now() }
      axis = null
      dx = 0
    }
    const onMove = (e) => {
      if (!start) return
      const t = e.touches[0]
      dx = t.clientX - start.x
      const dy = t.clientY - start.y
      if (!axis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
        axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y'
        if (getSelection()?.toString()) axis = 'y' // selecting text, not swiping
      }
      if (axis !== 'x') return
      e.preventDefault()
      const { prev: p, next: n } = swipeTo.current
      // Resist the drag when there's no chapter that way (Genesis 1, Revelation 22).
      const blocked = (dx > 0 && !p) || (dx < 0 && !n)
      const shift = blocked ? dx * 0.15 : dx * 0.45
      page.style.transition = 'none'
      page.style.translate = `${shift}px 0`
      page.style.opacity = String(1 - Math.min(Math.abs(shift) / 600, 0.3))
    }
    const onEnd = () => {
      if (!start) return
      const elapsed = performance.now() - start.time
      const swiped = axis === 'x'
      start = null
      if (!swiped) return
      const { prev: p, next: n, onNavigate: go } = swipeTo.current
      const target = dx < 0 ? n : p
      const far = Math.abs(dx) > Math.min(110, innerWidth * 0.28)
      const flick = Math.abs(dx) > 40 && Math.abs(dx) / elapsed > 0.5
      if (target && (far || flick)) {
        // Slide the old chapter out the way the finger went; the new one starts at the top.
        page.style.transition = 'translate 0.18s ease-in, opacity 0.18s ease-in'
        page.style.translate = `${dx < 0 ? -40 : 40}px 0`
        page.style.opacity = '0'
        setTimeout(() => { go(target); reset(false) }, 170)
      } else {
        reset(true)
      }
    }
    box.addEventListener('touchstart', onStart, { passive: true })
    box.addEventListener('touchmove', onMove, { passive: false })
    box.addEventListener('touchend', onEnd)
    box.addEventListener('touchcancel', onEnd)
    return () => {
      box.removeEventListener('touchstart', onStart)
      box.removeEventListener('touchmove', onMove)
      box.removeEventListener('touchend', onEnd)
      box.removeEventListener('touchcancel', onEnd)
    }
  }, [])
  const name = bookById[book]?.name
  const extra = bookById[book]?.testament === 'EXTRA'

  const verseProps = (v, first) => {
    const isFocus = !focusDismissed && containsVerse(focus, chapter, v)
    const isSel = range && v >= range.from && v <= range.to
    const hl = marks.highlights[`${book}.${chapter}.${v}`]
    return {
      'data-v': first ? v : undefined,
      className: `v ${hl ? `hl-${hl}` : ''} ${isFocus ? 'focus' : ''} ${isSel ? 'sel' : ''}`,
      onClick: (e) => {
        if (openName(e)) return
        // Don't hijack a drag-to-select of the text itself.
        if (getSelection()?.toString()) return
        pick(v, extending || e.shiftKey || e.metaKey || e.ctrlKey)
      },
      onKeyDown: (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        if (!openName(e)) pick(v, extending || e.shiftKey)
      },
      role: 'button',
      tabIndex: first ? 0 : -1,
      title: 'Show cross-references',
    }
  }
  // The selection as a ref, and its highlight color if every verse in it shares one.
  const selectedRef = range && { book, chapter, verse: range.from, endVerse: range.to > range.from ? range.to : undefined }
  const selectedColor = (() => {
    if (!range) return null
    const colors = new Set()
    for (let v = range.from; v <= range.to; v++) colors.add(marks.highlights[`${book}.${chapter}.${v}`] ?? null)
    return colors.size === 1 ? [...colors][0] : null
  })()

  // A tapped name or number opens its details instead of selecting the verse.
  const openName = (e) => {
    const num = e.target.closest?.('[data-num]')
    if (num) {
      e.stopPropagation()
      onNumber(+num.dataset.num, num.dataset.word)
      return true
    }
    const el = e.target.closest?.('[data-nm]')
    if (!el) return false
    e.stopPropagation()
    onName(el.dataset.nm.split(','), bookById[book].testament === 'NT')
    return true
  }
  const linked = (html, v) => ({ __html: linkNumbers(linkNames(html, names.get(v))) })
  // Notes start at a verse; its number gets a small note icon that opens the note.
  const notesAt = new Map()
  for (const n of marks.notes) {
    const r = parseOsis(n.ref)
    if (r.book === book && r.chapter === chapter) notesAt.set(r.verse ?? 1, r)
  }
  const num = (v, first) =>
    first && (
      <>
        <sup className={`vn ${hasRefs.has(v) ? 'has-refs' : ''}`}>{v}</sup>
        {notesAt.has(v) && (
          <button
            className="note-mark"
            aria-label={`Open note on ${label(notesAt.get(v))}`}
            onClick={(e) => { e.stopPropagation(); setNoteRef(notesAt.get(v)) }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></svg>
          </button>
        )}
      </>
    )

  return (
    <main className="reader" ref={scrollRef} onScroll={onScroll}>
      <article className="page" ref={pageRef}>
        <header className="chapter-head">
          <p className="eyebrow">{extra ? 'R. H. Charles translation · 1917' : VERSIONS[version].name}</p>
          <h1>{name} <span>{chapter}</span></h1>
          <p className="hint">Tap a verse for cross-references and copying, or a name or number for its meaning.</p>
        </header>
        {extra && chapter === 1 && <p className="canon-note"><strong>About this book.</strong> {ENOCH_NOTE}</p>}

        {state.status === 'loading' && (
          <div className="skeleton" aria-label="Loading chapter">
            {Array.from({ length: 8 }, (_, i) => <span key={i} style={{ width: `${70 + ((i * 37) % 30)}%` }} />)}
          </div>
        )}
        {state.status === 'error' && (
          <div className="error">
            <p>Couldn’t load {name} {chapter}{extra ? '' : ` (${version})`}.</p>
            <p className="muted">{state.error}. This is usually temporary.</p>
            <button className="retry" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </div>
        )}

        {state.status === 'ready' && (
          <div className="text">
            {state.blocks.map((b, i) => {
              if (b.type === 'heading') return <h2 key={i} className={`subhead ${b.kind}`} dangerouslySetInnerHTML={{ __html: b.html }} />
              if (b.type === 'line')
                return (
                  <p key={i} className={`poetry indent-${b.indent} ${b.row ? 'table-row' : ''}`}>
                    <span {...verseProps(b.verse, b.first)}>
                      {num(b.verse, b.first)}
                      <span dangerouslySetInnerHTML={linked(b.html, b.verse)} />
                    </span>
                  </p>
                )
              return (
                <p key={i} className="prose">
                  {b.segs.map((s, j) => (
                    <Fragment key={j}>
                      <span {...verseProps(s.verse, s.first)}>
                        {num(s.verse, s.first)}
                        <span dangerouslySetInnerHTML={linked(s.html, s.verse)} />
                      </span>{' '}
                    </Fragment>
                  ))}
                </p>
              )
            })}
          </div>
        )}

        <nav className="pager" aria-label="Chapter navigation">
          {prev ? (
            <button onClick={() => onNavigate(prev)}>← {bookById[prev.book].name} {prev.chapter}</button>
          ) : <span />}
          {next && <button onClick={() => onNavigate(next)}>{bookById[next.book].name} {next.chapter} →</button>}
        </nav>
        {extra ? (
          <p className="copyright">
            {ENOCH_NOTE} Public domain; text from{' '}
            <a href="https://en.wikisource.org/wiki/The_Book_of_Enoch_(Charles)" target="_blank" rel="noreferrer">Wikisource</a>, with Charles’s critical sigla (⌈ ⌉ †) removed for readability.
          </p>
        ) : (
        <p className="copyright">{VERSIONS[version].copyright}</p>
        )}
      </article>

      {range && state.status === 'ready' && (
        <div className="selbar" role="toolbar" aria-label="Selected verses">
          <span className="selbar-ref">{label({ book, chapter, verse: range.from, endVerse: range.to > range.from ? range.to : undefined })}</span>
          <button className={`selbar-btn ${extending ? 'on' : ''}`} aria-pressed={extending} onClick={() => setExtending((x) => !x)} title="Then tap another verse (or shift-click)">
            {extending ? 'Tap a verse…' : 'Select more'}
          </button>
          <div className="selbar-swatches" role="group" aria-label="Highlight">
            {COLORS.map((c) => {
              const on = selectedColor === c
              return (
                <button
                  key={c}
                  className={`swatch hl-${c} ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  aria-label={on ? `Remove ${c} highlight` : `Highlight ${c}`}
                  onClick={() => { setHighlight(selectedRef, on ? null : c); clearSelection() }}
                />
              )
            })}
          </div>
          <button className="selbar-btn" onClick={() => setNoteRef(selectedRef)}>Note</button>
          {canShare && <button className="selbar-btn" onClick={() => setShareRef(selectedRef)}>{shared ? 'Shared ✓' : 'Share'}</button>}
          <button className="selbar-btn primary" onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</button>
          <button className="selbar-close" onClick={clearSelection} aria-label="Clear selection">✕</button>
        </div>
      )}
      {shareRef && (
        <ShareSheet
          shareRef={shareRef}
          onClose={() => setShareRef(null)}
          onShared={() => {
            setShareRef(null)
            setShared(true)
            setTimeout(() => { setShared(false); clearSelection() }, 1200)
          }}
        />
      )}
      {noteRef && <NoteEditor noteRef={noteRef} onClose={() => { setNoteRef(null); if (range) clearSelection() }} />}
    </main>
  )
}
