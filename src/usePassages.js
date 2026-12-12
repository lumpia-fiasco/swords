import { useEffect, useState } from 'react'
import { getPassages } from './text.js'
import { useVersion } from './version.js'

// Fetches verse text for a list of refs in one batched request.
export function usePassages(refs) {
  const version = useVersion()
  const key = `${version}:${refs.join(';')}`
  const [map, setMap] = useState(new Map())
  const [error, setError] = useState(null)
  useEffect(() => {
    let live = true
    setMap(new Map())
    setError(null)
    if (refs.length) getPassages(refs, version).then((m) => live && setMap(m)).catch((e) => live && setError(e.message))
    return () => { live = false }
  }, [key])
  return { map, error }
}
