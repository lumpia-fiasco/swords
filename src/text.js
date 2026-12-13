// Bible text, all served by Mantles itself: the Berean Standard Bible and the King James Version
// (both public domain; built by scripts/build-bible.mjs) and 1 Enoch (R. H. Charles, built by
// scripts/build-enoch.mjs). One JSON file per book holds every chapter in the reader's block format:
//   { type: 'heading', html, kind: 'sub' | 'note' }
//   { type: 'para', segs: [{ chapter, verse, html, first }], gap? }
//   { type: 'line', chapter, verse, html, indent, first, gap? }   (poetry)
// A book is fetched once and then works offline from the browser's cache.
import { parseOsis, toOsis } from './ref.js'

const PATH = { BSB: '/bsb', KJV: '/kjv' }
const cache = new Map()

function load(url) {
  if (!cache.has(url)) {
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error('Couldn’t load this passage')
      return r.json()
    })
    p.catch(() => cache.delete(url))
    cache.set(url, p)
  }
  return cache.get(url)
}

// 1 Enoch is stored a chapter per file; the Bible a book per file.
const chapterBlocks = async (book, chapter, version) =>
  book === 'Enoch' ? load(`/enoch/${chapter}.json`) : (await load(`${PATH[version] ?? PATH.BSB}/${book}.json`))[chapter]

export async function getChapter(book, chapter, version = 'BSB') {
  const blocks = await chapterBlocks(book, chapter, version)
  if (!blocks) throw new Error('Chapter not found')
  return blocks
}

const noNotes = (html) => html.replace(/<sup class="fn"[^>]*>.*?<\/sup>/g, '')

// Verse texts for one ref (a verse, a range, or a range across chapters): [{ verse, html }].
async function passage(ref, version) {
  const endCh = ref.endChapter ?? ref.chapter
  const out = new Map()
  for (let ch = ref.chapter; ch <= endCh; ch++) {
    const from = ch === ref.chapter ? ref.verse ?? 1 : 1
    const to = ch === endCh ? ref.endVerse ?? (ref.endChapter ? Infinity : ref.verse ?? Infinity) : Infinity
    for (const b of (await chapterBlocks(ref.book, ch, version).catch(() => null)) ?? []) {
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

/** Many refs at once. Returns Map<osis, [{verse, html}]>; a verse the translation lacks gives []. */
export async function getPassages(refs, version = 'BSB') {
  const out = new Map()
  await Promise.all(
    refs.map(async (r) => {
      const ref = typeof r === 'string' ? parseOsis(r) : r
      out.set(toOsis(ref), await passage(ref, version).catch(() => []))
    }),
  )
  return out
}

// ---------- Word search, done in the browser over the whole text ----------
const indexes = new Map()
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘`]/g, "'")
function getIndex(version) {
  if (!indexes.has(version)) {
    const p = load(`${PATH[version] ?? PATH.BSB}/search.json`).then((rows) =>
      rows.map(([ref, text, red]) => ({ ref, text, red, folded: ` ${fold(text).replace(/[^a-z0-9']+/g, ' ')} ` })),
    )
    p.catch(() => indexes.delete(version))
    indexes.set(version, p)
  }
  return indexes.get(version)
}

/**
 * Verses containing every word of the query (whole words), or the exact phrase if it's in
 * quotes. Returns [{ ref, heading, text, red }] in Bible order; red is where the words of Jesus are.
 */
export async function search(query, version = 'BSB') {
  const rows = await getIndex(version)
  const phrase = /^["“].*["”]$/.test(query.trim())
  const words = fold(query).replace(/["“”]/g, '').replace(/[^a-z0-9']+/g, ' ').trim().split(' ').filter(Boolean)
  if (!words.length) return []
  const needles = phrase ? [` ${words.join(' ')} `] : words.map((w) => ` ${w} `)
  return rows.filter((r) => needles.every((n) => r.folded.includes(n))).map(({ ref, text, red }) => ({ ref, heading: null, text, red }))
}
