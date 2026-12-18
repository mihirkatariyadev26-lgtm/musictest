import { useState } from 'react'
import { login, signup } from '../api'

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function update(field) {
    return (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const session = mode === 'login'
        ? await login({ email: form.email, password: form.password })
        : await signup({ email: form.email, password: form.password })
      onAuthenticated(session)
    } catch (submitError) {
      setError(submitError.message || 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-hero">
        <div className="brand">
          <span className="brand-mark">S</span>
          <span className="brand-name">synq</span>
        </div>
        <h1 className="hero-title">
          One link.<br />
          One queue.<br />
          <span>Perfectly in sync.</span>
        </h1>
        <p className="hero-copy">
          Save the YouTube tracks you love, build a personal playlist, then open a room
          and listen together - both screens playing the same track at the same moment.
        </p>
        <div className="hero-features">
          <div className="feature"><span>+</span> Paste a YouTube link to add a song</div>
          <div className="feature"><span>*</span> Host / Guest / Mix listening modes</div>
          <div className="feature"><span>~</span> Synced dual video previews</div>
        </div>
        <div className="hero-wave" aria-hidden="true">
          {[38, 62, 45, 80, 55, 92, 68, 40, 74, 58].map((height, index) => (
            <span key={index} style={{ '--bar-height': `${height}%` }} />
          ))}
        </div>
      </section>

      <section className="auth-card">
        <div className="auth-tabs" role="tablist" aria-label="Authentication">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => { setMode('login'); setError('') }}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
            onClick={() => { setMode('signup'); setError('') }}
          >
            Sign up
          </button>
        </div>

        <div className="auth-card-head">
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p>{mode === 'login' ? 'Pick up where your playlist left off.' : 'Start your shared listening space.'}</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <label className="field">
              <span className="field-label">Display name (local only)</span>
              <input
                className="field-input"
                type="text"
                value={form.name}
                onChange={update('name')}
                placeholder="Alex"
              />
            </label>
          )}
          <label className="field">
            <span className="field-label">Email</span>
            <input
              className="field-input"
              type="email"
              value={form.email}
              onChange={update('email')}
              placeholder="you@example.com"
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              className="field-input"
              type="password"
              value={form.password}
              onChange={update('password')}
              placeholder="At least 6 characters"
              minLength={6}
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-btn" type="submit" disabled={busy}>
            {busy ? 'One moment...' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>
        <p className="auth-note">Connected to backend auth (refresh-token session).</p>
      </section>
    </main>
  )
}
