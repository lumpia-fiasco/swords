import { useCallback, useEffect, useState } from 'react'
import { useAccount } from '../account.js'
import {
  acceptFriend,
  deleteShare,
  inviteLink,
  loadFeed,
  loadFriends,
  loadMe,
  removeFriend,
  requestFriend,
  saveProfile,
  takeInvite,
  timeAgo,
  useMe,
} from '../social.js'
import { parseOsis } from '../ref.js'
import { usePassages } from '../usePassages.js'
import AccountBox from './AccountBox.jsx'
import VerseCard from './VerseCard.jsx'
import Comments from './Comments.jsx'

// Profiles, friends and the feed of what friends share. Needs an account.
export default function FriendsPanel({ onOpen }) {
  const account = useAccount()
  const me = useMe()

  if (account.status === 'loading') return null
  if (account.status !== 'signed-in') {
    return (
      <div>
        <h2 className="panel-title">Friends</h2>
        <p className="panel-intro">
          Connect with friends to see the verses they share and the notes they choose to show you, and to comment on each
          other’s notes. Sign in to make a profile.
        </p>
        <AccountBox title="Sign in" sub="No password: we email you a sign-in link. Your highlights and notes sync too." />
      </div>
    )
  }
  if (me.status === 'error') {
    return (
      <p className="panel-intro">
        Couldn’t load your profile. <button className="chip" onClick={loadMe}>Try again</button>
      </p>
    )
  }
  if (me.status !== 'ready') return <p className="muted">Loading…</p>
  if (!me.profile) {
    return (
      <div>
        <h2 className="panel-title">Make your profile</h2>
        <p className="panel-intro">Friends find you by your username. Only signed-in Mantles users can see your profile.</p>
        <ProfileForm />
      </div>
    )
  }
  return <Social me={me.profile} onOpen={onOpen} />
}

function ProfileForm({ profile, onDone }) {
  const [form, setForm] = useState({ display_name: profile?.display_name ?? '', username: profile?.username ?? '', bio: profile?.bio ?? '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const field = (k) => ({ value: form[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) })
  return (
    <form
      className="profile-form"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        try {
          await saveProfile(form)
          onDone?.()
        } catch (err) {
          setError(err.message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <label>
        <span>Name</span>
        <input required maxLength={50} autoComplete="name" placeholder="Your name" {...field('display_name')} />
      </label>
      <label>
        <span>Username</span>
        <div className="at-input">
          <span aria-hidden="true">@</span>
          <input
            required
            minLength={3}
            maxLength={20}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="username"
            {...field('username')}
            onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
          />
        </div>
      </label>
      <label>
        <span>About you <em>(optional)</em></span>
        <textarea rows={2} maxLength={200} placeholder="A line about you or your church" {...field('bio')} />
      </label>
      {error && <p className="account-error">{error}</p>}
      <div className="profile-form-actions">
        {onDone && <button type="button" className="selbar-btn" onClick={onDone}>Cancel</button>}
        <button className="selbar-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

function Social({ me, onOpen }) {
  // Arriving from a friend's invite link opens the Friends list with their username filled in.
  const [inviteName] = useState(takeInvite)
  const [view, setView] = useState({ tab: inviteName ? 'friends' : 'feed' })
  const [person, setPerson] = useState(null)
  const [editing, setEditing] = useState(false)

  if (person) return <Person person={person} me={me} onBack={() => setPerson(null)} onOpen={onOpen} />
  if (editing) {
    return (
      <div>
        <button className="back" onClick={() => setEditing(false)}>← Back</button>
        <h2 className="panel-title">Edit profile</h2>
        <ProfileForm profile={me} onDone={() => setEditing(false)} />
      </div>
    )
  }
  return (
    <div>
      <div className="me-bar">
        <div>
          <h2 className="panel-title">{me.display_name}</h2>
          <p className="handle">@{me.username}</p>
        </div>
        <button className="chip" onClick={() => setEditing(true)}>Edit profile</button>
      </div>
      <div className="chips social-tabs" role="tablist">
        {[['feed', 'Feed'], ['friends', 'Friends']].map(([id, name]) => (
          // Tapping Feed again reloads it.
          <button key={id} role="tab" aria-selected={view.tab === id} className={`chip ${view.tab === id ? 'on' : ''}`} onClick={() => setView((v) => ({ tab: id, n: (v.n ?? 0) + 1 }))}>
            {name}
          </button>
        ))}
      </div>
      {view.tab === 'feed' ? (
        <Feed key={view.n} me={me} onOpen={onOpen} onPerson={setPerson} empty={<FeedEmpty onFriends={() => setView({ tab: 'friends' })} />} />
      ) : (
        <Friends me={me} initialName={inviteName} onPerson={setPerson} />
      )}
    </div>
  )
}

function FeedEmpty({ onFriends }) {
  return (
    <div className="muted feed-empty">
      <p>Nothing here yet.</p>
      <p>
        To share a verse, tap it in the reader and choose <strong>Share</strong>. To share a note, open it and turn on{' '}
        <strong>Friends can see this</strong>. <button className="linkish" onClick={onFriends}>Add friends</button> to see what they share.
      </p>
    </div>
  )
}

function Feed({ me, personId = null, onOpen, onPerson, empty }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState(null)
  const refresh = useCallback(() => {
    setError(null)
    return loadFeed(personId).then(setItems).catch((e) => setError(e.message))
  }, [personId])
  useEffect(() => {
    refresh()
  }, [refresh])
  const { map } = usePassages(items ? [...new Set(items.map((i) => i.ref))] : [])

  if (error) {
    return (
      <p className="error small">
        {error} <button className="chip" onClick={refresh}>Try again</button>
      </p>
    )
  }
  if (!items) return <p className="muted">Loading…</p>
  return (
    <>
      {items.length === 0 ? (
        empty
      ) : (
        <ul className="feed">
          {items.map((it) => (
            <li key={it.key} className="post">
              <p className="post-head">
                {onPerson && it.user.id !== me.id ? (
                  <button className="post-author" onClick={() => onPerson(it.user)}>{it.user.display_name}</button>
                ) : (
                  <strong className="post-author">{it.user.id === me.id ? 'You' : it.user.display_name}</strong>
                )}
                <span>{it.kind === 'note' ? 'shared a note' : 'shared'} · {timeAgo(it.time)}</span>
                {it.kind === 'share' && it.user.id === me.id && (
                  <button
                    className="comment-delete"
                    onClick={async () => {
                      if (!confirm('Remove this from your friends’ feeds?')) return
                      try {
                        await deleteShare(it.id)
                        setItems((l) => l.filter((x) => x.key !== it.key))
                      } catch (e) {
                        setError(e.message)
                      }
                    }}
                  >
                    Remove
                  </button>
                )}
              </p>
              {it.kind === 'share' && it.body && <p className="post-body">{it.body}</p>}
              <ul className="cards">
                <VerseCard osis={it.ref} verses={map.get(it.ref)} onOpen={() => onOpen(parseOsis(it.ref))} note={it.kind === 'note' ? it.body : null} />
              </ul>
              {it.kind === 'note' && <Comments noteUser={it.user.id} noteRef={it.ref} count={it.comments} />}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Friends({ me, initialName, onPerson }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [name, setName] = useState(initialName ?? '')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const refresh = useCallback(() => loadFriends().then(setData).catch((e) => setError(e.message)), [])
  useEffect(() => {
    refresh()
  }, [refresh])

  const act = async (fn) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const m = await fn()
      if (typeof m === 'string') setMessage(m)
      await refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const copyInvite = async () => {
    const link = inviteLink(me.username)
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Mantles', text: `Add me as a friend on Mantles: @${me.username}`, url: link })
        return
      }
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {}
  }

  return (
    <div className="friends">
      <form
        className="account-form add-friend"
        onSubmit={(e) => {
          e.preventDefault()
          act(async () => {
            const m = await requestFriend(name)
            setName('')
            return m
          })
        }}
      >
        <div className="at-input">
          <span aria-hidden="true">@</span>
          <input
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Friend’s username"
            aria-label="Friend’s username"
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_@]/g, ''))}
          />
        </div>
        <button className="selbar-btn primary" disabled={busy || !name.trim()}>Add friend</button>
      </form>
      <p className="account-hint">
        Or send them your invite link. <button className="linkish" onClick={copyInvite}>{copied ? 'Link copied ✓' : 'Copy invite link'}</button>
      </p>
      {message && <p className="notes-message">{message}</p>}
      {error && <p className="account-error">{error}</p>}

      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <>
          {data.incoming.length > 0 && (
            <section className="group">
              <h3>Requests <span className="count">{data.incoming.length}</span></h3>
              <ul className="people">
                {data.incoming.map((p) => (
                  <li key={p.id}>
                    <Who p={p} />
                    <button className="selbar-btn primary" disabled={busy} onClick={() => act(() => acceptFriend(p.id))}>Accept</button>
                    <button className="selbar-btn" disabled={busy} onClick={() => act(() => removeFriend(p.id))}>Decline</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="group">
            <h3>Friends <span className="count">{data.friends.length}</span></h3>
            {data.friends.length === 0 ? (
              <p className="muted small">No friends yet. Add someone by their username.</p>
            ) : (
              <ul className="people">
                {data.friends.map((p) => (
                  <li key={p.id}>
                    <button className="person-btn" onClick={() => onPerson(p)}>
                      <Who p={p} />
                      <span className="person-go" aria-hidden="true">›</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {data.outgoing.length > 0 && (
            <section className="group">
              <h3>Waiting for them <span className="count">{data.outgoing.length}</span></h3>
              <ul className="people">
                {data.outgoing.map((p) => (
                  <li key={p.id}>
                    <Who p={p} />
                    <button className="selbar-btn" disabled={busy} onClick={() => act(() => removeFriend(p.id))}>Cancel</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function Who({ p }) {
  return (
    <span className="who">
      <span className="avatar" aria-hidden="true">{initials(p.display_name)}</span>
      <span>
        <span className="who-name">{p.display_name}</span>
        <span className="who-handle">@{p.username}</span>
      </span>
    </span>
  )
}

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

function Person({ person, me, onBack, onOpen }) {
  const [removed, setRemoved] = useState(false)
  return (
    <div>
      <button className="back" onClick={onBack}>← Friends</button>
      <div className="me-bar">
        <div>
          <h2 className="panel-title">{person.display_name}</h2>
          <p className="handle">@{person.username}</p>
        </div>
        {!removed && (
          <button
            className="chip"
            onClick={async () => {
              if (!confirm(`Remove ${person.display_name} from your friends? You’ll stop seeing each other’s shared verses and notes.`)) return
              await removeFriend(person.id)
              setRemoved(true)
            }}
          >
            Remove friend
          </button>
        )}
      </div>
      {person.bio && <p className="panel-intro">{person.bio}</p>}
      {removed ? (
        <p className="muted">Removed from your friends.</p>
      ) : (
        <Feed me={me} personId={person.id} onOpen={onOpen} empty={<p className="muted">{person.display_name} hasn’t shared anything yet.</p>} />
      )}
    </div>
  )
}
