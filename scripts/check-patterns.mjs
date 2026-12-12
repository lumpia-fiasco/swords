// Checks that every reference in src/patterns.js and src/topics.js has text in both translations.
// Usage: npm run check-patterns
import { readFileSync } from 'node:fs'
import { PATTERNS } from '../src/patterns.js'
import { TOPICS } from '../src/topics.js'
import { parseOsis } from '../src/ref.js'

const refs = [
  ...new Set([...PATTERNS.flatMap((p) => p.rows.flatMap((r) => [...r.a, ...r.b])), ...TOPICS.flatMap((t) => t.sections.flatMap((s) => s.refs))]),
].filter((r) => !r.startsWith('Enoch.'))
let bad = 0
for (const version of ['bsb', 'kjv']) {
  const have = new Set(JSON.parse(readFileSync(new URL(`../public/${version}/search.json`, import.meta.url), 'utf8')).map(([ref]) => ref))
  const missing = refs.filter((o) => {
    const r = parseOsis(o)
    return !have.has(`${r.book}.${r.chapter}.${r.verse ?? 1}`)
  })
  console.log(`${version.toUpperCase()}: ${missing.length ? `missing ${missing.join(', ')}` : 'all found'}`)
  bad += missing.length
}
console.log(`${PATTERNS.length} patterns, ${TOPICS.length} topics, ${refs.length} unique refs`)
process.exitCode = bad ? 1 : 0
