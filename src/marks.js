// Highlights and notes, kept only on this device (localStorage). They're tied to verses, not to
// a translation, so they show in both the NLT and the KJV. Components read them through
// useMarks(), which re-renders on any change, including changes made in another tab.
import { useSyncExternalStore } from 'react'
import { BOOKS } from './books.js'
import { parseOsis, toOsis } from './ref.js'

const KEY = 'marks'
export const COLORS = ['yellow', 'green', 'blue', 'pink']

// { highlights: { "John.3.16": "yellow" }, notes: [{ id, ref: "John.3.16-17", text, created, updated }] }
const empty = () => ({ highlights: {}, notes: [] })

function read() {
  try {
    const m = JSON.parse(localStorage.getItem(KEY))
    return m && typeof m === 'object' ? { highlights: m.highlights ?? {}, notes: m.notes ?? [] } : empty()
  } catch {
    return empty()
  }
}

let marks = read()
const listeners = new Set()

function commit(next) {
  marks = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {}
  askToPersist()
  listeners.forEach((l) => l())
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
  const highlights = { ...marks.highlights }
  for (const k of verseKeys(ref)) {
    if (color) highlights[k] = color
    else delete highlights[k]
  }
  commit({ ...marks, highlights })
}

/** The note written for exactly this ref, if any. */
export function noteFor(ref) {
  const osis = toOsis(ref)
  return marks.notes.find((n) => n.ref === osis) ?? null
}

/** Create or update the note for a ref; empty text deletes it. */
export function saveNote(ref, text) {
  const osis = toOsis(ref)
  const now = Date.now()
  const existing = marks.notes.find((n) => n.ref === osis)
  let notes
  if (!text.trim()) notes = marks.notes.filter((n) => n.ref !== osis)
  else if (existing) notes = marks.notes.map((n) => (n.ref === osis ? { ...n, text, updated: now } : n))
  else notes = [...marks.notes, { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, ref: osis, text, created: now, updated: now }]
  commit({ ...marks, notes })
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
    ...m.notes.map((n) => ({ kind: 'note', ref: n.ref, text: n.text, updated: n.updated, color: m.highlights[verseKeys(parseOsis(n.ref))[0]] ?? null })),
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
  const highlights = { ...marks.highlights }
  let addedHighlights = 0
  for (const [k, color] of Object.entries(data.highlights ?? {})) {
    if (!COLORS.includes(color) || !/^[\w]+\.\d+\.\d+$/.test(k)) continue
    if (highlights[k] !== color) addedHighlights++
    highlights[k] = color
  }
  const notes = [...marks.notes]
  let addedNotes = 0
  for (const n of data.notes ?? []) {
    if (!n?.ref || typeof n.text !== 'string') continue
    const i = notes.findIndex((x) => x.ref === n.ref)
    // Keep whichever version of a note was edited most recently.
    if (i < 0) { notes.push(n); addedNotes++ }
    else if ((n.updated ?? 0) > (notes[i].updated ?? 0)) { notes[i] = n; addedNotes++ }
  }
  commit({ highlights, notes })
  return { highlights: addedHighlights, notes: addedNotes }
}
