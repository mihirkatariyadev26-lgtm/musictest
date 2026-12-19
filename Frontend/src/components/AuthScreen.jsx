import { useState } from 'react'
import { login, signup } from '../api'

export default function AuthScreen({ initialMode = 'login', onAuthenticated, onBackToHome }) {
  const [mode, setMode] = useState(initialMode)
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
    } catch {
      setError(mode === 'login'
        ? "Those details didn't quite match. Give them another try."
        : "Your listening corner couldn't be made just now. Check your details and try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <header className="auth-page-top">
        <button className="auth-back" type="button" onClick={onBackToHome}>
          <span aria-hidden="true">←</span> Back home
        </button>
        <div className="brand">
          <span className="brand-mark">s</span>
          <span className="brand-name">synq</span>
        </div>
      </header>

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
          <p>{mode === 'login' ? 'Your songs are right where you left them.' : 'Make a little room for your music.'}</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <label className="field">
              <span className="field-label">What should we call you?</span>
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
        <p className="auth-note">A little music goes a long way.</p>
      </section>
      <p className="auth-page-foot">Made for sharing the songs you love.</p>
    </main>
  )
}
