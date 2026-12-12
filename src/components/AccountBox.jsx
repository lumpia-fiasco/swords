import { useState } from 'react'
import { accountsEnabled, deleteAccount, sendCode, signOut, syncSoon, useAccount, verifyCode } from '../account.js'

const ago = (t) => {
  if (!t) return 'not yet'
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  return new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

// Sign in with an emailed code to sync highlights and notes between devices.
export default function AccountBox({ title = 'Sync across your devices', sub = 'Sign in with your email to keep your highlights and notes on every device. No password: we email you a sign-in link.' }) {
  const account = useAccount()
  const [step, setStep] = useState('email') // email | code
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  if (!accountsEnabled || account.status === 'loading') return null

  const act = async (fn) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(/fetch|network/i.test(e.message) ? 'Couldn’t reach the server. Check your connection and try again.' : e.message)
    } finally {
      setBusy(false)
    }
  }

  if (account.status === 'signed-in') {
    return (
      <section className="account signed-in">
        <div>
          <p className="account-title">Syncing to your account</p>
          <p className="account-sub">
            {account.email} · {account.syncing ? 'Syncing…' : `Synced ${ago(account.lastSync)}`}
          </p>
          {account.error && <p className="account-error">{account.error}</p>}
        </div>
        <div className="account-actions">
          <button className="chip" onClick={() => syncSoon(0)} disabled={account.syncing}>Sync now</button>
          <button className="chip" onClick={() => act(signOut)}>Sign out</button>
        </div>
        <button
          className="account-link"
          onClick={() => {
            if (confirm('Delete your account? Your profile, friends, shared verses, comments and synced highlights and notes are removed for good. What’s saved on this device stays.')) act(deleteAccount)
          }}
        >
          Delete account
        </button>
        {error && <p className="account-error">{error}</p>}
      </section>
    )
  }

  return (
    <section className="account">
      <p className="account-title">{title}</p>
      <p className="account-sub">{sub}</p>
      {step === 'email' ? (
        <form
          className="account-form"
          onSubmit={(e) => {
            e.preventDefault()
            act(async () => {
              await sendCode(email.trim())
              setStep('code')
            })
          }}
        >
          <input
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Email address"
          />
          <button className="selbar-btn primary" disabled={busy || !email.trim()}>{busy ? 'Sending…' : 'Email me a link'}</button>
        </form>
      ) : (
        <form
          className="account-form"
          onSubmit={(e) => {
            e.preventDefault()
            act(() => verifyCode(email.trim(), code))
          }}
        >
          <input
            required
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={8}
            placeholder="Code from the email"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            aria-label={`Code sent to ${email}`}
          />
          <button className="selbar-btn primary" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Sign in'}</button>
          <button type="button" className="account-link" onClick={() => { setStep('email'); setCode(''); setError(null) }}>
            Use a different email
          </button>
        </form>
      )}
      {step === 'code' && !error && (
        <p className="account-hint">
          Check {email} (it can take a minute). Open the link on this device in this browser, or type the code here if the email has one.
        </p>
      )}
      {error && <p className="account-error">{error}</p>}
      <p className="account-fine">
        Your highlights and notes are private unless you share them. <a href="/privacy.html" target="_blank" rel="noreferrer">Privacy</a>
      </p>
    </section>
  )
}
