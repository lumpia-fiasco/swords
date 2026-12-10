// Optional accounts (Supabase) that sync highlights and notes between devices.
// Without VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY the app works exactly as before, with
// everything kept on the device. The anon key is meant to be public: Row Level Security in
// supabase/schema.sql is what keeps each person's rows private.
//
// Sign-in is by a one-time code emailed to the person (no passwords). A code works inside an
// iPhone home-screen app, where an emailed link would open in Safari instead. The email also
// carries a link, which works in an ordinary browser.
import { useSyncExternalStore } from 'react'
import { changesSince, mergeRemote, setLocalChangeHandler } from './marks.js'

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const accountsEnabled = !!(URL_ && KEY)

const LAST_SYNC = 'lastSync'

// ---------- State for the UI ----------
let state = { status: accountsEnabled ? 'loading' : 'off', email: null, syncing: false, lastSync: readLastSync(), error: null }
const listeners = new Set()
const set = (patch) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
export function useAccount() {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state)
}

function readLastSync() {
  try {
    return +localStorage.getItem(LAST_SYNC) || 0
  } catch {
    return 0
  }
}
function writeLastSync(t) {
  try {
    localStorage.setItem(LAST_SYNC, String(t))
  } catch {}
  set({ lastSync: t })
}

// ---------- Client (loaded only when accounts are configured) ----------
let clientPromise = null
function client() {
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(URL_, KEY, {
      // PKCE keeps the emailed link's result in the query string, away from the app's #/Book.ch.v links.
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }),
  )
  return clientPromise
}

export async function startAccounts() {
  if (!accountsEnabled) return
  const sb = await client()
  sb.auth.onAuthStateChange((event, session) => {
    const email = session?.user?.email ?? null
    set({ status: email ? 'signed-in' : 'signed-out', email })
    if (event === 'SIGNED_IN') syncSoon(0)
  })
  const { data } = await sb.auth.getSession()
  set({ status: data.session ? 'signed-in' : 'signed-out', email: data.session?.user?.email ?? null })
  // Tidy away ?code=… after following an emailed link.
  if (new URLSearchParams(location.search).has('code')) history.replaceState(null, '', location.pathname + location.hash)
  if (data.session) syncSoon(0)

  // Sync after local edits, and whenever the app comes back to the foreground.
  setLocalChangeHandler(() => syncSoon(1500))
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncSoon(0))
}

// ---------- Sign in / out ----------
export async function sendCode(email) {
  const sb = await client()
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname },
  })
  if (error) throw new Error(friendly(error))
}

export async function verifyCode(email, code) {
  const sb = await client()
  const { error } = await sb.auth.verifyOtp({ email, token: code.trim(), type: 'email' })
  if (error) throw new Error(friendly(error))
}

export async function signOut() {
  const sb = await client()
  await sb.auth.signOut()
  // The next sign-in (maybe to a different account) should upload what's on this device fresh.
  writeLastSync(0)
}

/** Remove everything synced to the account, then sign out so this device doesn't re-upload it. */
export async function deleteSyncedData() {
  const sb = await client()
  for (const [table, key] of [['highlights', 'verse'], ['notes', 'ref']]) {
    // Row Level Security limits this to the signed-in person's own rows.
    const { error } = await sb.from(table).delete().neq(key, '')
    if (error) throw new Error('Couldn’t delete your synced data. Please try again.')
  }
  await signOut()
}

function friendly(error) {
  const m = error.message || ''
  if (/rate limit|too many/i.test(m)) return 'Too many tries. Please wait a minute and try again.'
  if (/expired|invalid/i.test(m)) return 'That code didn’t work. Check it, or send a new one.'
  if (/fetch|network/i.test(m)) return 'Couldn’t reach the server. Check your connection and try again.'
  return m || 'Something went wrong. Please try again.'
}

// ---------- Sync ----------
let timer = 0
let running = null
export function syncSoon(delay = 0) {
  if (!accountsEnabled || state.status !== 'signed-in') return
  clearTimeout(timer)
  timer = setTimeout(() => {
    running ??= sync().finally(() => (running = null))
  }, delay)
}

async function fetchAll(sb, table) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select('*').range(from, from + 999)
    if (error) throw error
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

// Pull everything, merge (newest edit wins), then push what changed here since the last sync.
async function sync() {
  const sb = await client()
  set({ syncing: true, error: null })
  try {
    const startedAt = Date.now()
    const [highlights, notes] = await Promise.all([fetchAll(sb, 'highlights'), fetchAll(sb, 'notes')])
    mergeRemote({ highlights, notes })
    const out = changesSince(state.lastSync)
    if (out.highlights.length) {
      const { error } = await sb.from('highlights').upsert(out.highlights, { onConflict: 'user_id,verse' })
      if (error) throw error
    }
    if (out.notes.length) {
      const { error } = await sb.from('notes').upsert(out.notes, { onConflict: 'user_id,ref' })
      if (error) throw error
    }
    writeLastSync(startedAt)
  } catch (e) {
    set({ error: navigator.onLine === false ? 'Offline. Changes will sync when you’re back online.' : 'Couldn’t sync just now. It will try again.' })
    console.warn('Sync failed', e)
  } finally {
    set({ syncing: false })
  }
}
