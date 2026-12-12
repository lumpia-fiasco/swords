// Builds the Berean Standard Bible (public domain since 2023) from its official USFM files.
// Download: https://bereanbible.com/bsb_usfm.zip, unzip, then:
//   npm run bsb -- path/to/usfm-folder
// Output:
//   public/bsb/<Book>.json   { "<chapter>": blocks } in the reader's block format (see nlt.js)
//   public/bsb/search.json   [["John.3.16", "plain text"], …] for local word search
//
// Kept: section headings, psalm titles, paragraphs, poetry lines, the words of Jesus (red),
// footnotes (as hover markers) and LORD/GOD in small capitals. Dropped: parallel-passage lines
// under headings, and the markers for words the translators supplied (the BSB prints them plainly).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BOOKS } from '../src/books.js'

const SRC = process.argv[2]
if (!SRC) throw new Error('Usage: npm run bsb -- <folder of BSB .usfm files>')
const OUT = new URL('../public/bsb/', import.meta.url)

// USFM book codes → the app's book ids, in canonical order.
const CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ')
const canon = BOOKS.filter((b) => b.testament !== 'EXTRA')
if (CODES.length !== canon.length) throw new Error('Book list mismatch')

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const attr = (s) => esc(s).replace(/"/g, '&quot;')

// A footnote's readable text: drop its own reference ("1:5") and the formatting markers.
function noteText(body) {
  return body
    .replace(/^\+\s*/, '')
    .replace(/\\fr [^\\]*/g, '')
    .replace(/\\ref ([^|\\]*)\|[^\\]*\\ref\*/g, '$1')
    .replace(/\\f[a-z]+\*?\s?/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim()
}

// Inline USFM → HTML pieces split at verse numbers: [{ verse, html }]. `state` carries the open
// words-of-Jesus span and the current verse across lines.
function inline(text, state) {
  const notes = []
  text = text
    .replace(/\\f (.*?)\\f\*/g, (_, body) => `\u0001${notes.push(noteText(body)) - 1}\u0001`)
    .replace(/\\ref ([^|\\]*)\|[^\\]*\\ref\*/g, '$1')
    .replace(/\\add\*?\s?/g, (m) => (m.endsWith(' ') ? ' ' : ''))
  const pieces = []
  let html = state.wj ? '<span class="red">' : ''
  const flush = () => {
    if (state.wj) html += '</span>'
    const clean = html.replace(/<span class="red"><\/span>/g, '').replace(/\s+/g, ' ')
    if (clean.trim()) pieces.push({ verse: state.verse, html: clean.trim() })
    html = state.wj ? '<span class="red">' : ''
  }
  for (const tok of text.split(/(\\v \d+\s?|\\wj\*|\\wj\s)/)) {
    const v = tok.match(/^\\v (\d+)/)
    if (v) {
      flush()
      state.verse = +v[1]
    } else if (tok === '\\wj*') {
      html += '</span>'
      state.wj = false
    } else if (/^\\wj\s$/.test(tok)) {
      html += '<span class="red">'
      state.wj = true
    } else {
      html += esc(tok)
        .replace(/\bLORD\b/g, '<span class="sc">Lord</span>')
        .replace(/\bGOD\b/g, '<span class="sc">God</span>')
        .replace(/\u0001(\d+)\u0001/g, (_, i) => `<sup class="fn" tabindex="0" data-note="${attr(notes[i])}">✱</sup>`)
    }
  }
  flush()
  return pieces
}

const plain = (html) =>
  html
    .replace(/<sup class="fn"[^>]*>.*?<\/sup>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()

const files = Object.fromEntries(readdirSync(SRC).filter((f) => f.endsWith('.usfm')).map((f) => [f.slice(0, 3), join(SRC, f)]))
mkdirSync(OUT, { recursive: true })
const search = []
let problems = 0

CODES.forEach((code, bi) => {
  const book = canon[bi]
  const chapters = {}
  let blocks = null
  let pending = [] // headings that come before the first chapter marker
  let para = null
  let gap = false
  let seen = new Set()
  let chapter = 0
  const state = { verse: 0, wj: false }
  const add = (b) => (blocks ? blocks.push(b) : pending.push(b))

  for (const raw of readFileSync(files[code], 'utf8').split(/\r?\n/)) {
    const m = raw.match(/^\\([a-z]+\d?)\s?(.*)$/)
    if (!m) continue
    const [, tag, rest] = m
    const text = rest.trim()
    if (tag === 'c') {
      chapter = +text
      blocks = chapters[chapter] = [...pending]
      pending = []
      para = null
      seen = new Set()
      state.verse = 0
      state.wj = false
      continue
    }
    if (['id', 'h', 'toc1', 'toc2', 'toc3', 'mt1', 'r'].includes(tag)) continue
    if (tag === 'b') { para = null; gap = true; continue }
    if (['s1', 's2', 'ms'].includes(tag)) {
      para = null
      add({ type: 'heading', html: inline(text, { verse: 0, wj: false }).map((p) => p.html).join(' '), kind: 'sub' })
      continue
    }
    // Psalm titles and acrostic letters. A title may open verse 1; the number then goes on the
    // first line of the psalm itself.
    if (tag === 'd' || tag === 'qa') {
      para = null
      const pieces = inline(text, state)
      if (pieces.length) add({ type: 'heading', html: pieces.map((p) => p.html).join(' '), kind: 'note' })
      continue
    }
    const pieces = inline(text, state)
    const first = (v) => (seen.has(v) ? false : (seen.add(v), true))
    if (['q1', 'q2', 'qr', 'li1', 'li2'].includes(tag)) {
      para = null
      const indent = tag === 'qr' ? 3 : tag.endsWith('2') ? 2 : 1
      for (const p of pieces) {
        add({ type: 'line', chapter, verse: p.verse, html: p.html, indent, first: first(p.verse), ...(gap ? { gap: true } : {}) })
        gap = false
      }
      continue
    }
    if (['p', 'm', 'pc', 'lf', 'nb'].includes(tag)) {
      para = { type: 'para', segs: [], ...(gap ? { gap: true } : {}) }
      gap = false
      add(para)
      for (const p of pieces) para.segs.push({ chapter, verse: p.verse, html: p.html, first: first(p.verse) })
      if (!para.segs.length) blocks?.pop()
      continue
    }
    console.warn(`${code}: unhandled \\${tag}`)
    problems++
  }

  // Checks: chapter count, verses present, and nothing outside a verse.
  const count = Object.keys(chapters).length
  if (count !== book.chapters) { console.warn(`${book.id}: ${count} chapters, expected ${book.chapters}`); problems++ }
  for (const [ch, bl] of Object.entries(chapters)) {
    const byVerse = new Map()
    for (const b of bl) {
      for (const s of b.type === 'para' ? b.segs : b.type === 'line' ? [b] : []) {
        if (!s.verse) { console.warn(`${book.id} ${ch}: text outside a verse`); problems++ }
        byVerse.set(s.verse, [...(byVerse.get(s.verse) ?? []), s.html])
      }
    }
    for (const [v, parts] of [...byVerse].sort((a, b) => a[0] - b[0])) search.push([`${book.id}.${ch}.${v}`, plain(parts.join(' '))])
  }
  writeFileSync(new URL(`${book.id}.json`, OUT), JSON.stringify(chapters))
})

writeFileSync(new URL('search.json', OUT), JSON.stringify(search))
console.log(`${search.length} verses${problems ? `, ${problems} problems` : ''}`)
