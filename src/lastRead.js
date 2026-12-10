// Where the reader was last reading (chapter + the verse at the top of the screen), kept on
// this device so reopening the app continues from there.
import { bookById } from './books.js'

const KEY = 'lastRead'

export function loadLastRead() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY))
    const book = bookById[r?.book]
    if (!book || !(r.chapter >= 1 && r.chapter <= book.chapters)) return null
    return { book: r.book, chapter: r.chapter, verse: r.verse >= 1 ? r.verse : 1 }
  } catch {
    return null
  }
}

export function saveLastRead(book, chapter, verse) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ book, chapter, verse }))
  } catch {}
}
