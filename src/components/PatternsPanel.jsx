import { useEffect, useMemo, useRef, useState } from 'react'
import { PATTERNS, PATTERN_GROUPS, patternById } from '../patterns.js'
import { parseOsis, label } from '../ref.js'

const norm = (s) => s.toLowerCase().replace(/[’'`]/g, '')

function remembered() {
  try {
    return localStorage.getItem('pattern') ?? PATTERNS[0].id
  } catch {
    return PATTERNS[0].id
  }
}

function RefButton({ osis, focus, onOpen }) {
  const ref = parseOsis(osis)
  const on = focus.book === ref.book && focus.chapter === ref.chapter && focus.verse === ref.verse
  return (
    <button className={`pat-ref ${on ? 'on' : ''}`} onClick={() => onOpen(ref)} aria-pressed={on}>
      {label(ref)}
    </button>
  )
}

// Where the reader was in Patterns, kept while switching tabs (the panel unmounts).
const memory = { group: 'All', query: '', showDetail: false }

// The Patterns tab: a list of shadows and their fulfillments, then one pattern's detail.
export default function PatternsPanel({ focus, onOpen }) {
  const [group, setGroupState] = useState(memory.group)
  const [query, setQueryState] = useState(memory.query)
  const [currentId, setCurrentId] = useState(remembered)
  const [showDetail, setShowDetailState] = useState(memory.showDetail)
  const current = patternById[currentId] ?? PATTERNS[0]
  const listRef = useRef(null)
  const setGroup = (g) => setGroupState((memory.group = g))
  const setQuery = (q) => setQueryState((memory.query = q))
  const setShowDetail = (v) => setShowDetailState((memory.showDetail = v))

  // Back from a pattern, keep it in view in the list (but open the tab at the top).
  const wasDetail = useRef(showDetail)
  useEffect(() => {
    if (wasDetail.current && !showDetail) listRef.current?.querySelector('.pat-item.on')?.scrollIntoView({ block: 'nearest' })
    wasDetail.current = showDetail
  }, [showDetail])

  const list = useMemo(() => {
    const q = norm(query.trim())
    return PATTERNS.filter((p) => {
      if (group !== 'All' && p.group !== group) return false
      if (!q) return true
      return norm(`${p.a} ${p.b} ${p.summary} ${p.rows.map((r) => r.point).join(' ')}`).includes(q)
    })
  }, [group, query])

  const pick = (id) => {
    setCurrentId(id)
    setShowDetail(true)
    try { localStorage.setItem('pattern', id) } catch {}
  }

  if (showDetail) {
    return (
      <article className="pat-detail" key={current.id}>
        <button className="back" onClick={() => setShowDetail(false)}>← All patterns</button>
        <p className="eyebrow">{current.group}</p>
        <h2 className="pat-heading">
          <span>{current.a}</span>
          <span className="pat-arrow" aria-hidden="true">→</span>
          <span className="pat-fulfilled">{current.b}</span>
        </h2>
        <p className="pat-summary">{current.summary}</p>
        <div className="pat-table" role="table" aria-label={`${current.a} and ${current.b}`}>
          {current.rows.map((r, i) => (
            <div className="pat-row" role="row" key={i}>
              <span className="pat-point" role="cell">{r.point}</span>
              <span className="pat-refs" role="cell" data-label="Shadow">
                {r.a.map((o) => <RefButton key={o} osis={o} focus={focus} onOpen={onOpen} />)}
              </span>
              <span className="pat-refs fulfilled" role="cell" data-label="Fulfillment">
                {r.b.map((o) => <RefButton key={o} osis={o} focus={focus} onOpen={onOpen} />)}
              </span>
            </div>
          ))}
        </div>
      </article>
    )
  }

  return (
    <div className="patterns">
      <p className="panel-intro">Shadows and their fulfillment: people, events and institutions that point ahead to Christ, point by point.</p>
      <input
        className="pat-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a pattern…"
        aria-label="Find a pattern"
      />
      <div className="pat-groups" role="tablist" aria-label="Pattern groups">
        {['All', ...PATTERN_GROUPS].map((g) => (
          <button key={g} role="tab" aria-selected={group === g} className={`pat-group ${group === g ? 'on' : ''}`} onClick={() => setGroup(g)}>
            {g}
          </button>
        ))}
      </div>
      <nav className="pat-list" aria-label="Patterns" ref={listRef}>
        {list.length === 0 && <p className="muted pat-empty">No patterns match.</p>}
        {list.map((p) => (
          <button key={p.id} className={`pat-item ${p.id === current.id ? 'on' : ''}`} onClick={() => pick(p.id)}>
            <span className="pat-a">{p.a}</span>
            <span className="pat-b">{p.b}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
