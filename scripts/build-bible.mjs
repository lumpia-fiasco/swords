// Builds a public-domain Bible from USFM files into the reader's format.
//   npm run bible -- bsb <folder>   Berean Standard Bible: https://bereanbible.com/bsb_usfm.zip
//   npm run bible -- kjv <folder>   King James Version (1769): https://ebible.org/Scriptures/eng-kjv2006_usfm.zip
// Output:
//   public/<version>/<Book>.json   { "<chapter>": blocks } in the reader's block format (see src/text.js)
//   public/<version>/search.json   [["John.3.16", "plain text", red?], …] for word search in the browser;
//                                  red, when present, is [[from, to], …]: the words of Jesus
//
// Kept: section headings, psalm titles, paragraphs, poetry lines, the words of Jesus (red),
// footnotes (as hover markers), LORD/GOD in small capitals, and in the KJV the translators'
// supplied words in italics. Dropped: parallel-passage lines under BSB headings, the KJV's
// Strong's numbers and ¶ paragraph signs (its paragraphs are kept as paragraphs).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BOOKS } from '../src/books.js'

const [version, SRC] = process.argv.slice(2)
if (!['bsb', 'kjv'].includes(version) || !SRC) throw new Error('Usage: npm run bible -- <bsb|kjv> <folder of .usfm files>')
const OUT = new URL(`../public/${version}/`, import.meta.url)
const SUPPLIED_ITALIC = version === 'kjv'

// USFM book codes → the app's book ids, in canonical order.
const CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ')
const canon = BOOKS.filter((b) => b.testament !== 'EXTRA')
if (CODES.length !== canon.length) throw new Error('Book list mismatch')

// Paragraph-level markers. Each starts a new chunk; its text may run over several lines.
const BLOCK = 'c|p|m|pc|q1|q2|q3|qr|li1|li2|lf|nb|b|d|qa|s1|s2|ms|r|id|h|toc\\d|mt\\d'
const SKIP = new Set(['id', 'h', 'toc1', 'toc2', 'toc3', 'mt1', 'mt2', 'mt3', 'r'])

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const attr = (s) => esc(s).replace(/"/g, '&quot;')

// Strip word-level tagging (\w word|strong="H1234"\w*) and normalize nested (\+) markers.
const untag = (s) => s.replace(/\\\+/g, '\\').replace(/\\w ([^|\\]*)(\|[^\\]*)?\\w\*/g, '$1')

// A footnote's readable text: drop its own reference ("1:5") and the formatting markers.
function noteText(body) {
  return body
    .replace(/^[+-]\s*/, '')
    .replace(/\\fr [^\\]*/g, '')
    .replace(/\\ref ([^|\\]*)\|[^\\]*\\ref\*/g, '$1')
    .replace(/\\(add|nd|tl)\*?\s?/g, '')
    .replace(/\\f[a-z]+\*?\s?/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim()
}

const smallCaps = (w) => `<span class="sc">${w[0]}${w.slice(1).toLowerCase()}</span>`

// Inline USFM → HTML pieces split at verse numbers: [{ verse, html }]. `state` carries the open
// words-of-Jesus span and the current verse across chunks.
function inline(text, state) {
  const notes = []
  text = untag(text)
    .replace(/\\f (.*?)\\f\*/g, (_, body) => `\u0001${notes.push(noteText(body)) - 1}\u0001`)
    .replace(/\\ref ([^|\\]*)\|[^\\]*\\ref\*/g, '$1')
    .replace(/¶\s*/g, '')
  const pieces = []
  let html = state.wj ? '<span class="red">' : ''
  const flush = () => {
    if (state.wj) html += '</span>'
    const clean = html
      .replace(/<span class="red">(\s*)<\/span>/g, '$1')
      .replace(/<em class="supplied">(\s*)<\/em>/g, '$1')
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.;:?!)])/g, '$1')
    if (clean.trim()) pieces.push({ verse: state.verse, html: clean.trim() })
    html = state.wj ? '<span class="red">' : ''
  }
  for (const tok of text.split(/(\\v \d+\s?|\\(?:wj|add|nd|tl)\*|\\(?:wj|add|nd|tl)\s)/)) {
    const v = tok.match(/^\\v (\d+)/)
    const mark = tok.match(/^\\(wj|add|nd|tl)(\*)?/)
    if (v) {
      flush()
      state.verse = +v[1]
    } else if (mark) {
      const [, name, close] = mark
      if (name === 'wj') {
        html += close ? '</span>' : '<span class="red">'
        state.wj = !close
      } else if (name === 'nd') {
        state.nd = !close
      } else if (name === 'add' && SUPPLIED_ITALIC) {
        html += close ? '</em>' : '<em class="supplied">'
      } else if (name === 'tl') {
        html += close ? '</em>' : '<em>'
      }
    } else {
      let t = esc(tok)
      // \nd marks the divine name; plain capitals (the BSB) mean the same.
      t = state.nd ? t.replace(/\b[A-Z][A-Za-z]+\b/g, smallCaps) : t
      html += t
        .replace(/\bLORD\b/g, smallCaps('LORD'))
        .replace(/\bGOD\b/g, smallCaps('GOD'))
        .replace(/\u0001(\d+)\u0001/g, (_, i) => `<sup class="fn" tabindex="0" data-note="${attr(notes[i])}">✱</sup>`)
    }
  }
  flush()
  return pieces
}

// A verse's plain text for search, plus where the words of Jesus are in it: [text, [[from, to], …]].
function plain(html) {
  const marked = html
    .replace(/<sup class="fn"[^>]*>.*?<\/sup>/g, '')
    .replace(/<span class="sc">([^<]*)<\/span>/g, '$1')
    .replace(/<span class="red">([\s\S]*?)<\/span>/g, '\u0002$1\u0003')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
  let text = ''
  const red = []
  for (const ch of marked) {
    if (ch === '\u0002') red.push([text.length, text.length])
    else if (ch === '\u0003') red[red.length - 1][1] = text.length
    else text += ch
  }
  // Join spans split only by a space (verse pieces joined across paragraphs or lines).
  const merged = red.filter(([a, b]) => b > a).reduce((out, r) => {
    const last = out[out.length - 1]
    if (last && text.slice(last[1], r[0]).trim() === '') last[1] = r[1]
    else out.push(r)
    return out
  }, [])
  return [text, merged]
}

// Files are named by book code somewhere in the name (GEN.usfm, 02-GENeng-kjv2006.usfm).
const files = {}
for (const f of readdirSync(SRC).filter((f) => f.endsWith('.usfm'))) {
  const code = readFileSync(join(SRC, f), 'utf8').match(/^\\id (\w{3})/m)?.[1]
  if (code) files[code] = join(SRC, f)
}
mkdirSync(OUT, { recursive: true })
const search = []
let problems = 0

CODES.forEach((code, bi) => {
  const book = canon[bi]
  if (!files[code]) throw new Error(`No file for ${code}`)
  const chapters = {}
  let blocks = null
  let pending = [] // headings that come before the first chapter marker
  let gap = false
  let seen = new Set()
  let chapter = 0
  const state = { verse: 0, wj: false, nd: false }
  const add = (b) => (blocks ? blocks.push(b) : pending.push(b))
  const first = (v) => (seen.has(v) ? false : (seen.add(v), true))

  const source = readFileSync(files[code], 'utf8').replace(/\r\n?/g, '\n')
  for (const chunk of source.split(new RegExp(`\\n(?=\\\\(?:${BLOCK})\\b)`))) {
    const m = chunk.match(/^\\([a-z]+\d?)\b\s?([\s\S]*)$/)
    if (!m) continue
    const [, tag, rest] = m
    const text = rest.replace(/\s+/g, ' ').trim()
    if (tag === 'c') {
      chapter = parseInt(text, 10)
      blocks = chapters[chapter] = [...pending]
      pending = []
      seen = new Set()
      state.verse = 0
      state.wj = false
      continue
    }
    if (SKIP.has(tag)) continue
    if (tag === 'b') { gap = true; continue }
    if (['s1', 's2', 'ms'].includes(tag)) {
      add({ type: 'heading', html: inline(text, { verse: 0, wj: false }).map((p) => p.html).join(' '), kind: 'sub' })
      continue
    }
    // Psalm titles and acrostic letters. A title may open verse 1 (the BSB does this); the number
    // then goes on the first line of the psalm itself.
    if (tag === 'd' || tag === 'qa') {
      const pieces = inline(text, state)
      if (pieces.length) add({ type: 'heading', html: pieces.map((p) => p.html).join(' '), kind: 'note' })
      continue
    }
    const pieces = inline(text, state)
    if (['q1', 'q2', 'q3', 'qr', 'li1', 'li2'].includes(tag)) {
      const indent = tag === 'qr' ? 3 : tag.endsWith('3') ? 3 : tag.endsWith('2') ? 2 : 1
      for (const p of pieces) {
        add({ type: 'line', chapter, verse: p.verse, html: p.html, indent, first: first(p.verse), ...(gap ? { gap: true } : {}) })
        gap = false
      }
      continue
    }
    if (['p', 'm', 'pc', 'lf', 'nb'].includes(tag)) {
      if (!pieces.length) continue
      add({ type: 'para', ...(gap ? { gap: true } : {}), segs: pieces.map((p) => ({ chapter, verse: p.verse, html: p.html, first: first(p.verse) })) })
      gap = false
      continue
    }
    console.warn(`${code}: unhandled \\${tag}`)
    problems++
  }

  // Checks: chapter count, and no text outside a verse.
  const count = Object.keys(chapters).length
  if (count !== book.chapters) { console.warn(`${book.id}: ${count} chapters, expected ${book.chapters}`); problems++ }
  for (const [ch, bl] of Object.entries(chapters)) {
    const byVerse = new Map()
    for (const b of bl) {
      for (const s of b.type === 'para' ? b.segs : b.type === 'line' ? [b] : []) {
        if (!s.verse) { console.warn(`${book.id} ${ch}: text outside a verse: ${s.html.slice(0, 60)}`); problems++ }
        byVerse.set(s.verse, [...(byVerse.get(s.verse) ?? []), s.html])
      }
    }
    for (const [v, parts] of [...byVerse].sort((a, b) => a[0] - b[0])) {
      const [text, red] = plain(parts.join(' '))
      search.push(red.length ? [`${book.id}.${ch}.${v}`, text, red] : [`${book.id}.${ch}.${v}`, text])
    }
  }
  writeFileSync(new URL(`${book.id}.json`, OUT), JSON.stringify(chapters))
})

writeFileSync(new URL('search.json', OUT), JSON.stringify(search))
console.log(`${version}: ${search.length} verses${problems ? `, ${problems} problems` : ''}`)
