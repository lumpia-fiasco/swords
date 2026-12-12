// Highlights and notes, kept on this device (localStorage) and, when signed in, synced to the
// account by src/account.js. They're tied to verses, not to a translation, so they show in both
// the BSB and the KJV. Components read them through useMarks(), which re-renders on any change,
// including changes made in another tab or pulled from another device.
import { useSyncExternalStore } from 'react'
import { BOOKS } from './books.js'
import { parseOsis, toOsis } from './ref.js'

const KEY = 'marks'
export const COLORS = ['yellow', 'green', 'blue', 'pink']

// {
//   highlights: { "John.3.16": "yellow" },
//   hlTimes:    { "John.3.16": 1733800000000 },        when each highlight last changed
//   notes:      [{ id, ref: "John.3.16-17", text, created, updated, shared }],   shared: friends can see it
//   removed:    { "h:John.3.16": time, "n:John.3.17-18": time }   deletions, so sync can pass them on
// }
const empty = () => ({ highlights: {}, hlTimes: {}, notes: [], removed: {} })

function read() {
  try {
    const m = JSON.parse(localStorage.getItem(KEY))
    if (!m || typeof m !== 'object') return empty()
    return { highlights: m.highlights ?? {}, hlTimes: m.hlTimes ?? {}, notes: m.notes ?? [], removed: m.removed ?? {} }
  } catch {
    return empty()
  }
}

let marks = read()
const listeners = new Set()

// Called after every change made on this device (not changes pulled from the account).
let onLocalChange = null
export function setLocalChangeHandler(fn) {
  onLocalChange = fn
}

function commit(next, { fromSync = false } = {}) {
  marks = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {}
  askToPersist()
  listeners.forEach((l) => l())
  if (!fromSync) onLocalChange?.()
}

// Ask the browser not to clear this site's storage under pressure. Best effort, once.
let persistAsked = false
function askToPersist() {
  if (persistAsked) return
  persistAsked = true
  navigator.storage?.persist?.().catch(() => {})
}

// Another tab changed the marks.
addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  marks = read()
  listeners.forEach((l) => l())
})

export function useMarks() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => marks,
  )
}

/** Every verse key ("John.3.16") a ref covers. Cross-chapter ranges stop at the first chapter. */
function verseKeys(ref) {
  const from = ref.verse ?? 1
  const to = ref.endChapter && ref.endChapter !== ref.chapter ? from : ref.endVerse ?? from
  return Array.from({ length: to - from + 1 }, (_, i) => `${ref.book}.${ref.chapter}.${from + i}`)
}

/** Color a ref's verses, or clear them with color = null. */
export function setHighlight(ref, color) {
  const now = Date.now()
  const highlights = { ...marks.highlights }
  const hlTimes = { ...marks.hlTimes }
  const removed = { ...marks.removed }
  for (const k of verseKeys(ref)) {
    if (color) {
      highlights[k] = color
      hlTimes[k] = now
      delete removed[`h:${k}`]
    } else if (highlights[k]) {
      delete highlights[k]
      delete hlTimes[k]
      removed[`h:${k}`] = now
    }
  }
  commit({ ...marks, highlights, hlTimes, removed })
}

/** The note written for exactly this ref, if any. */
export function noteFor(ref) {
  const osis = toOsis(ref)
  return marks.notes.find((n) => n.ref === osis) ?? null
}

/** Create or update the note for a ref; empty text deletes it. `shared` left out keeps the note's setting. */
export function saveNote(ref, text, shared) {
  const osis = toOsis(ref)
  const now = Date.now()
  const existing = marks.notes.find((n) => n.ref === osis)
  const removed = { ...marks.removed }
  let notes
  if (!text.trim()) {
    if (!existing) return
    notes = marks.notes.filter((n) => n.ref !== osis)
    removed[`n:${osis}`] = now
  } else {
    delete removed[`n:${osis}`]
    notes = existing
      ? marks.notes.map((n) => (n.ref === osis ? { ...n, text, updated: now, shared: shared ?? !!n.shared } : n))
      : [...marks.notes, { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, ref: osis, text, created: now, updated: now, shared: !!shared }]
  }
  commit({ ...marks, notes, removed })
}

export function deleteNote(ref) {
  saveNote(ref, '')
}

const bookOrder = Object.fromEntries(BOOKS.map((b, i) => [b.id, i]))
const sortKey = (osis) => {
  const r = parseOsis(osis)
  return [bookOrder[r.book] ?? 999, r.chapter, r.verse ?? 0]
}
const byBibleOrder = (a, b) => {
  const x = sortKey(a)
  const y = sortKey(b)
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/**
 * Everything marked, in Bible order: notes as their own entries, and highlighted verses grouped
 * into runs of the same color (John 3:16–17 rather than two entries).
 */
export function allMarks(m) {
  const runs = []
  const keys = Object.keys(m.highlights).sort(byBibleOrder)
  for (const k of keys) {
    const r = parseOsis(k)
    const last = runs.at(-1)
    if (last && last.color === m.highlights[k] && last.book === r.book && last.chapter === r.chapter && (last.endVerse ?? last.verse) === r.verse - 1) {
      last.endVerse = r.verse
    } else {
      runs.push({ book: r.book, chapter: r.chapter, verse: r.verse, color: m.highlights[k] })
    }
  }
  const items = [
    ...runs.map((r) => ({ kind: 'highlight', ref: toOsis(r), color: r.color })),
    ...m.notes.map((n) => ({ kind: 'note', ref: n.ref, text: n.text, updated: n.updated, shared: !!n.shared, color: m.highlights[verseKeys(parseOsis(n.ref))[0]] ?? null })),
  ]
  return items.sort((a, b) => byBibleOrder(a.ref, b.ref) || (a.kind === 'note' ? 1 : -1))
}

// ---------- Backup ----------

export function exportMarks() {
  return JSON.stringify({ app: 'Mantles', kind: 'highlights-and-notes', version: 1, exported: new Date().toISOString(), ...marks }, null, 2)
}

/** Merge a backup into what's here. Returns counts of what was added. */
export function importMarks(json) {
  const data = JSON.parse(json)
  if (!data || typeof data !== 'object' || (!data.highlights && !data.notes)) throw new Error('That file isn’t a Mantles backup.')
  const now = Date.now()
  const highlights = { ...marks.highlights }
  const hlTimes = { ...marks.hlTimes }
  const removed = { ...marks.removed }
  let addedHighlights = 0
  for (const [k, color] of Object.entries(data.highlights ?? {})) {
    if (!COLORS.includes(color) || !/^[\w]+\.\d+\.\d+$/.test(k)) continue
    if (highlights[k] === color) continue
    addedHighlights++
    highlights[k] = color
    hlTimes[k] = now
    delete removed[`h:${k}`]
  }
  const notes = [...marks.notes]
  let addedNotes = 0
  for (const n of data.notes ?? []) {
    if (!n?.ref || typeof n.text !== 'string') continue
    const i = notes.findIndex((x) => x.ref === n.ref)
    // Keep whichever version of a note was edited most recently.
    if (i < 0) { notes.push(n); addedNotes++; delete removed[`n:${n.ref}`] }
    else if ((n.updated ?? 0) > (notes[i].updated ?? 0)) { notes[i] = n; addedNotes++ }
  }
  commit({ highlights, hlTimes, notes, removed })
  return { highlights: addedHighlights, notes: addedNotes }
}

// ---------- Sync with an account (see src/account.js) ----------

/** Everything changed on this device after `since` (ms), as rows for the database. */
export function changesSince(since) {
  const highlights = []
  for (const [verse, color] of Object.entries(marks.highlights)) {
    const t = marks.hlTimes[verse] ?? 1 // highlights made before sync existed count as very old
    if (t > since) highlights.push({ verse, color, deleted: false, updated_at: t })
  }
  const notes = marks.notes
    .filter((n) => (n.updated ?? 1) > since)
    .map((n) => ({ ref: n.ref, body: n.text, created_at: n.created ?? null, updated_at: n.updated ?? 1, deleted: false, visibility: n.shared ? 'friends' : 'private' }))
  for (const [key, t] of Object.entries(marks.removed)) {
    if (t <= since) continue
    if (key.startsWith('h:')) highlights.push({ verse: key.slice(2), color: null, deleted: true, updated_at: t })
    else notes.push({ ref: key.slice(2), body: '', created_at: null, updated_at: t, deleted: true, visibility: 'private' })
  }
  return { highlights, notes }
}

/** Merge rows from the account into this device; for each verse or note, the newest edit wins. */
export function mergeRemote({ highlights: hRows = [], notes: nRows = [] }) {
  const highlights = { ...marks.highlights }
  const hlTimes = { ...marks.hlTimes }
  const removed = { ...marks.removed }
  const notes = [...marks.notes]
  let changed = false

  for (const r of hRows) {
    const local = highlights[r.verse] ? hlTimes[r.verse] ?? 1 : removed[`h:${r.verse}`] ?? 0
    if (r.updated_at <= local) continue
    changed = true
    if (r.deleted || !r.color) {
      delete highlights[r.verse]
      delete hlTimes[r.verse]
      removed[`h:${r.verse}`] = r.updated_at
    } else {
      highlights[r.verse] = r.color
      hlTimes[r.verse] = r.updated_at
      delete removed[`h:${r.verse}`]
    }
  }

  for (const r of nRows) {
    const i = notes.findIndex((n) => n.ref === r.ref)
    const local = i >= 0 ? notes[i].updated ?? 1 : removed[`n:${r.ref}`] ?? 0
    if (r.updated_at <= local) continue
    changed = true
    if (r.deleted) {
      if (i >= 0) notes.splice(i, 1)
      removed[`n:${r.ref}`] = r.updated_at
    } else {
      const note = { id: i >= 0 ? notes[i].id : `${r.updated_at.toString(36)}${r.ref}`, ref: r.ref, text: r.body, created: r.created_at ?? r.updated_at, updated: r.updated_at, shared: r.visibility === 'friends' }
      if (i >= 0) notes[i] = note
      else notes.push(note)
      delete removed[`n:${r.ref}`]
    }
  }

  if (changed) commit({ highlights, hlTimes, notes, removed }, { fromSync: true })
  return changed
}
