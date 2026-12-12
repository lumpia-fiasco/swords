// Which translation the reader, cards and search use. Both are public domain and served by
// Mantles itself (src/text.js); the BSB is the default.
import { createContext, useContext } from 'react'

export const VERSIONS = {
  BSB: {
    id: 'BSB',
    name: 'Berean Standard Bible',
    copyright: 'The Holy Bible, Berean Standard Bible (BSB), is dedicated to the public domain. bereanbible.com',
  },
  KJV: {
    id: 'KJV',
    name: 'King James Version',
    copyright:
      'The King James Version (1611; text of the 1769 Oxford edition) is in the public domain in most of the world. In the United Kingdom its rights are vested in the Crown. Words in italics were supplied by the translators.',
  },
}

export const DEFAULT_VERSION = 'BSB'
export const VersionContext = createContext(DEFAULT_VERSION)
export const useVersion = () => useContext(VersionContext)

// A saved choice of the NLT (no longer offered) becomes the BSB.
export function savedVersion() {
  try {
    const v = localStorage.getItem('version')
    return VERSIONS[v] ? v : DEFAULT_VERSION
  } catch {
    return DEFAULT_VERSION
  }
}
