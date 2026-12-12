// Profiles, friends, shared verses, shared notes and comments, on top of the optional accounts in
// src/account.js. What each person may see is enforced by Row Level Security in
// supabase/schema.sql: friends see each other's shares and the notes set to "friends", and nothing
// else; signed-out visitors see nothing at all.
import { useSyncExternalStore } from 'react'
import { accountsEnabled, client, getAccount, onAccountChange } from './account.js'

// ---------- The signed-in person's profile ----------
// status: idle (signed out) | loading | ready (profile may be null: not set up yet) | error
let me = { status: 'idle', profile: null }
const listeners = new Set()
const setMe = (next) => {
  me = next
  listeners.forEach((l) => l())
}
export function useMe() {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => me)
}

let loadedFor = null
export async function loadMe() {
  const { userId } = getAccount()
  loadedFor = userId
  if (!userId) return setMe({ status: 'idle', profile: null })
  setMe({ status: 'loading', profile: null })
  try {
    const sb = await client()
    const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (error) throw error
    if (data) profiles.set(data.id, data)
    if (loadedFor === userId) setMe({ status: 'ready', profile: data })
  } catch (e) {
    console.warn('Profile failed to load', e)
    if (loadedFor === userId) setMe({ status: 'error', profile: null })
  }
}
if (accountsEnabled) {
  onAccountChange(() => {
    const { userId } = getAccount()
    if (userId !== loadedFor) loadMe()
  })
}

const USERNAME = /^[a-z0-9_]{3,20}$/
export const cleanUsername = (s) => s.trim().replace(/^@/, '').toLowerCase()

export async function saveProfile({ username, display_name, bio }) {
  username = cleanUsername(username)
  display_name = display_name.trim()
  bio = bio.trim()
  if (!display_name) throw new Error('Add your name.')
  if (!USERNAME.test(username)) throw new Error('Usernames are 3–20 letters, numbers or underscores.')
  const sb = await client()
  const { data, error } = await sb
    .from('profiles')
    .upsert({ id: getAccount().userId, username, display_name, bio })
    .select()
    .single()
  if (error) throw new Error(error.code === '23505' ? `@${username} is taken. Try another.` : friendly(error))
  profiles.set(data.id, data)
  setMe({ status: 'ready', profile: data })
  return data
}

// ---------- Other people's profiles ----------
const profiles = new Map()

async function profilesFor(ids) {
  const missing = [...new Set(ids)].filter((id) => !profiles.has(id))
  if (missing.length) {
    const sb = await client()
    const { data, error } = await sb.from('profiles').select('*').in('id', missing)
    if (error) throw error
    for (const p of data) profiles.set(p.id, p)
  }
  return (id) => profiles.get(id) ?? { id, username: '', display_name: 'Someone', bio: '' }
}

export async function findByUsername(username) {
  const sb = await client()
  const { data, error } = await sb.from('profiles').select('*').eq('username', cleanUsername(username)).maybeSingle()
  if (error) throw new Error(friendly(error))
  if (data) profiles.set(data.id, data)
  return data
}

// ---------- Friends ----------

/** { friends, incoming, outgoing }, each a list of profiles. */
export async function loadFriends() {
  const sb = await client()
  const uid = getAccount().userId
  const { data, error } = await sb.from('friendships').select('*')
  if (error) throw new Error(friendly(error))
  const other = (f) => (f.requester === uid ? f.addressee : f.requester)
  const get = await profilesFor(data.map(other))
  const byName = (a, b) => a.display_name.localeCompare(b.display_name)
  return {
    friends: data.filter((f) => f.status === 'accepted').map((f) => get(other(f))).sort(byName),
    incoming: data.filter((f) => f.status === 'pending' && f.addressee === uid).map((f) => get(f.requester)),
    outgoing: data.filter((f) => f.status === 'pending' && f.requester === uid).map((f) => get(f.addressee)),
  }
}

/** Send a request by username. If they already asked you, this accepts theirs. Returns a message. */
export async function requestFriend(username) {
  const name = cleanUsername(username)
  if (!name) throw new Error('Enter a username.')
  const person = await findByUsername(name)
  if (!person) throw new Error(`No one has the username @${name}.`)
  const uid = getAccount().userId
  if (person.id === uid) throw new Error('That’s you!')
  const sb = await client()
  const { data: existing, error } = await sb.from('friendships').select('*').or(pair(uid, person.id))
  if (error) throw new Error(friendly(error))
  const row = existing[0]
  if (row?.status === 'accepted') return `You and ${person.display_name} are already friends.`
  if (row?.requester === uid) return `You’ve already asked ${person.display_name}.`
  if (row) {
    await acceptFriend(person.id)
    return `You and ${person.display_name} are now friends.`
  }
  const ins = await sb.from('friendships').insert({ requester: uid, addressee: person.id })
  if (ins.error) throw new Error(friendly(ins.error))
  return `Request sent to ${person.display_name}.`
}

export async function acceptFriend(requesterId) {
  const sb = await client()
  const { error } = await sb.from('friendships').update({ status: 'accepted' }).eq('requester', requesterId).eq('addressee', getAccount().userId)
  if (error) throw new Error(friendly(error))
}

/** Decline a request, cancel one you sent, or unfriend. */
export async function removeFriend(otherId) {
  const sb = await client()
  const { error } = await sb.from('friendships').delete().or(pair(getAccount().userId, otherId))
  if (error) throw new Error(friendly(error))
}

const pair = (a, b) => `and(requester.eq.${a},addressee.eq.${b}),and(requester.eq.${b},addressee.eq.${a})`

// ---------- Feed ----------
const FEED_SIZE = 60

/**
 * Shared verses and shared notes, newest first: from you and your friends, or from one person.
 * Items: { kind: 'share' | 'note', key, id?, user, ref, body, time, comments }
 */
export async function loadFeed(personId = null) {
  const sb = await client()
  const uid = getAccount().userId
  let ids = [personId]
  if (!personId) {
    const { data, error } = await sb.from('friendships').select('requester, addressee').eq('status', 'accepted')
    if (error) throw new Error(friendly(error))
    ids = [uid, ...data.map((f) => (f.requester === uid ? f.addressee : f.requester))]
  }
  const [shares, notes] = await Promise.all([
    sb.from('shares').select('*').in('user_id', ids).order('created_at', { ascending: false }).limit(FEED_SIZE),
    sb
      .from('notes')
      .select('user_id, ref, body, updated_at')
      .in('user_id', ids)
      .eq('visibility', 'friends')
      .eq('deleted', false)
      .order('updated_at', { ascending: false })
      .limit(FEED_SIZE),
  ])
  if (shares.error || notes.error) throw new Error(friendly(shares.error || notes.error))

  const counts = new Map()
  if (notes.data.length) {
    const { data, error } = await sb.from('note_comments').select('note_user, note_ref').in('note_user', [...new Set(notes.data.map((n) => n.user_id))]).limit(5000)
    if (error) throw new Error(friendly(error))
    for (const c of data) counts.set(`${c.note_user}|${c.note_ref}`, (counts.get(`${c.note_user}|${c.note_ref}`) ?? 0) + 1)
  }

  const get = await profilesFor([...shares.data.map((s) => s.user_id), ...notes.data.map((n) => n.user_id)])
  return [
    ...shares.data.map((s) => ({ kind: 'share', key: `s:${s.id}`, id: s.id, user: get(s.user_id), ref: s.ref, body: s.body, time: Date.parse(s.created_at) })),
    ...notes.data.map((n) => ({
      kind: 'note',
      key: `n:${n.user_id}|${n.ref}`,
      user: get(n.user_id),
      ref: n.ref,
      body: n.body,
      time: n.updated_at,
      comments: counts.get(`${n.user_id}|${n.ref}`) ?? 0,
    })),
  ]
    .sort((a, b) => b.time - a.time)
    .slice(0, FEED_SIZE)
}

/** Post a verse or passage (an OSIS ref) to friends' feeds, with an optional thought. */
export async function shareVerse(ref, body = '') {
  const sb = await client()
  const { error } = await sb.from('shares').insert({ ref, body: body.trim() })
  if (error) throw new Error(friendly(error))
}

export async function deleteShare(id) {
  const sb = await client()
  const { error } = await sb.from('shares').delete().eq('id', id)
  if (error) throw new Error(friendly(error))
}

// ---------- Comments on shared notes ----------

export async function loadComments(noteUser, noteRef) {
  const sb = await client()
  const { data, error } = await sb
    .from('note_comments')
    .select('*')
    .eq('note_user', noteUser)
    .eq('note_ref', noteRef)
    .order('created_at')
  if (error) throw new Error(friendly(error))
  const get = await profilesFor(data.map((c) => c.author))
  return data.map((c) => ({ id: c.id, author: get(c.author), body: c.body, time: Date.parse(c.created_at) }))
}

export async function addComment(noteUser, noteRef, body) {
  const sb = await client()
  const { error } = await sb.from('note_comments').insert({ note_user: noteUser, note_ref: noteRef, body: body.trim() })
  if (error) throw new Error(error.code === '23503' || error.code === '42501' ? 'This note isn’t shared anymore.' : friendly(error))
}

export async function deleteComment(id) {
  const sb = await client()
  const { error } = await sb.from('note_comments').delete().eq('id', id)
  if (error) throw new Error(friendly(error))
}

// ---------- Invite links: https://…/?friend=username ----------
let invite = null
try {
  const params = new URLSearchParams(location.search)
  invite = params.get('friend') ? cleanUsername(params.get('friend')) : null
  if (invite) {
    params.delete('friend')
    const q = params.toString()
    history.replaceState(null, '', location.pathname + (q ? `?${q}` : '') + location.hash)
  }
} catch {}
/** The username from an invite link this visit, once. */
export const takeInvite = () => {
  const u = invite
  invite = null
  return u
}
export const hasInvite = () => !!invite
export const inviteLink = (username) => `${location.origin}/?friend=${encodeURIComponent(username)}`

export function timeAgo(t) {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

function friendly(error) {
  const m = error?.message || ''
  if (/fetch|network/i.test(m)) return 'Couldn’t reach the server. Check your connection and try again.'
  return 'Something went wrong. Please try again.'
}
