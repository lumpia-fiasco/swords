// The Berean Standard Bible, served by Mantles itself (public domain; built by scripts/build-bsb.mjs).
// One JSON file per book holds every chapter in the reader's block format, so a book is fetched
// once and then works offline from the browser's cache.
import { parseOsis, toOsis } from './ref.js'

const books = new Map()
function getBook(book) {
  if (!books.has(book)) {
    const p = fetch(`/bsb/${book}.json`).then((r) => {
      if (!r.ok) throw new Error('Couldn’t load this book')
      return r.json()
    })
    p.catch(() => books.delete(book))
    books.set(book, p)
  }
  return books.get(book)
}

export async function bsbChapter(book, chapter) {
  const blocks = (await getBook(book))[chapter]
  if (!blocks) throw new Error('Chapter not found')
  return blocks
}

const noNotes = (html) => html.replace(/<sup class="fn"[^>]*>.*?<\/sup>/g, '')

// Verse texts for one ref (a verse, a range, or a range across chapters): [{ verse, html }].
async function passage(ref) {
  const chapters = await getBook(ref.book)
  const endCh = ref.endChapter ?? ref.chapter
  const out = new Map()
  for (let ch = ref.chapter; ch <= endCh; ch++) {
    const from = ch === ref.chapter ? ref.verse ?? 1 : 1
    const to = ch === endCh ? ref.endVerse ?? (ref.endChapter ? Infinity : ref.verse ?? Infinity) : Infinity
    for (const b of chapters[ch] ?? []) {
      for (const s of b.type === 'para' ? b.segs : b.type === 'line' ? [b] : []) {
        if (s.verse < from || s.verse > to) continue
        const key = `${ch}.${s.verse}`
        const prev = out.get(key)
        out.set(key, { verse: s.verse, html: prev ? `${prev.html} ${noNotes(s.html)}` : noNotes(s.html) })
      }
    }
  }
  return [...out.values()]
}

/** Map<osis, [{verse, html}]>, like getPassages for the NLT API. */
export async function bsbPassages(refs) {
  const out = new Map()
  await Promise.all(
    refs.map(async (r) => {
      const ref = typeof r === 'string' ? parseOsis(r) : r
      out.set(toOsis(ref), await passage(ref).catch(() => []))
    }),
  )
  return out
}

// ---------- Word search, done in the browser over the whole text ----------
let index = null
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘`]/g, "'")
function getIndex() {
  index ??= fetch('/bsb/search.json')
    .then((r) => {
      if (!r.ok) throw new Error('Couldn’t load the search index')
      return r.json()
    })
    .then((rows) => rows.map(([ref, text]) => ({ ref, text, folded: ` ${fold(text).replace(/[^a-z0-9']+/g, ' ')} ` })))
  index.catch(() => (index = null))
  return index
}

/**
 * Verses containing every word of the query (whole words), or the exact phrase if it's in
 * quotes. Returns [{ ref, heading, text }] in Bible order.
 */
export async function bsbSearch(query) {
  const rows = await getIndex()
  const q = fold(query).trim()
  const phrase = /^["“].*["”]$/.test(query.trim())
  const words = q.replace(/["“”]/g, '').replace(/[^a-z0-9']+/g, ' ').trim().split(' ').filter(Boolean)
  if (!words.length) return []
  const needles = phrase ? [` ${words.join(' ')} `] : words.map((w) => ` ${w} `)
  return rows.filter((r) => needles.every((n) => r.folded.includes(n))).map(({ ref, text }) => ({ ref, heading: null, text }))
}
