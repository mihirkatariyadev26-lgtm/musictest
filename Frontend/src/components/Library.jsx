import { useState } from 'react'
import { getRoom } from '../api'
import { ACCESS_MODES } from '../constants'
import { displayName, thumbnailUrl } from '../utils'

export default function Library({ user, songs, loadingSongs, onAddSong, onDeleteSong, onCreateRoom, onLogout }) {
  const [link, setLink] = useState('')
  const [roomName, setRoomName] = useState('Late night listening')
  const [mode, setMode] = useState('host')
  const [joinCode, setJoinCode] = useState('')
  const [error, setError] = useState('')
  const [joinError, setJoinError] = useState('')
  const [adding, setAdding] = useState(false)
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState(false)

  async function handleAdd(event) {
    event.preventDefault()
    if (!link.trim()) return
    setError('')
    setAdding(true)
    try {
      await onAddSong(link)
      setLink('')
    } catch (addError) {
      setError(addError.message)
    } finally {
      setAdding(false)
    }
  }

  async function handleCreateRoom(event) {
    event.preventDefault()
    setCreating(true)
    try {
      await onCreateRoom({ name: roomName.trim(), mode })
    } catch (createError) {
      setError(createError.message)
    } finally {
      setCreating(false)
    }
  }

  async function handleJoinRoom(event) {
    event.preventDefault()
    if (!joinCode.trim()) return
    setJoinError('')
    setJoining(true)
    try {
      const roomDoc = await getRoom(joinCode.trim())
      const mappedMode = roomDoc.playSource === 'guest' ? 'guests' : (roomDoc.playSource || 'host')
      await onCreateRoom({ name: `Room ${roomDoc.roomCode}`, mode: mappedMode, existing: roomDoc })
    } catch (err) {
      setJoinError(err.message)
    } finally {
      setJoining(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand-mark small">S</span>
          <span className="brand-name">synq</span>
          <span className="topbar-divider" />
          <span className="topbar-section">Your library</span>
        </div>
        <div className="topbar-right">
          <span className="user-chip">{displayName(user)}</span>
          <span className="avatar">{displayName(user).slice(0, 1).toUpperCase()}</span>
          <button className="ghost-btn" type="button" onClick={onLogout}>Log out</button>
        </div>
      </header>

      <main className="library">
        <div className="library-header">
          <p className="eyebrow">PERSONAL SPACE</p>
          <h1 className="page-title">Your music, ready to share.</h1>
          <p className="page-subtitle">Add YouTube links to your playlist, then open a room to listen together.</p>
        </div>

        <div className="library-grid">
          <section className="panel playlist-panel">
            <div className="panel-head">
              <div className="panel-heading">
                <span className="panel-icon" aria-hidden="true">♫</span>
                <div>
                  <h2 className="panel-title">Playlist</h2>
                  <p className="panel-subtitle">{songs.length} {songs.length === 1 ? 'track' : 'tracks'} saved</p>
                </div>
              </div>
              <span className="panel-badge">only you can edit</span>
            </div>

            <form className="add-form" onSubmit={handleAdd}>
              <label className="field-label" htmlFor="song-link">Add a YouTube link</label>
              <div className="input-row">
                <input
                  id="song-link"
                  className="text-input"
                  type="url"
                  value={link}
                  onChange={(event) => setLink(event.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                />
                <button className="primary-btn" type="submit" disabled={adding || !link.trim()}>
                  {adding ? 'Adding...' : 'Add song'}
                </button>
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <p className="hint">We parse the video ID and save it to your backend playlist.</p>
            </form>

            {loadingSongs ? (
              <p className="empty-state">Loading your playlist...</p>
            ) : songs.length === 0 ? (
              <div className="empty-state">
                <span>S</span>
                <p>Your playlist is empty. Paste a YouTube link above to add the first track.</p>
              </div>
            ) : (
              <ul className="song-list">
                {songs.map((song, index) => (
                  <li className="song-row" key={song.id}>
                    <span className="song-index">{String(index + 1).padStart(2, '0')}</span>
                    <img className="thumb" src={thumbnailUrl(song.id)} alt="" />
                    <div className="song-meta">
                      <span className="song-title">{song.title}</span>
                      <span className="song-sub">{song.channel} &middot; {song.duration}</span>
                    </div>
                    <button
                      className="icon-btn"
                      type="button"
                      aria-label={`Remove ${song.title}`}
                      title="Remove from playlist"
                      onClick={() => onDeleteSong(song.id)}
                    >
                      x
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel room-setup">
            <div className="panel-head">
              <div className="panel-heading">
                <span className="panel-icon" aria-hidden="true">◎</span>
                <div>
                  <h2 className="panel-title">Start a listening room</h2>
                  <p className="panel-subtitle">Invite someone in and stay perfectly in sync.</p>
                </div>
              </div>
            </div>

            <form onSubmit={handleCreateRoom}>
              <label className="field-label" htmlFor="room-name">Room name</label>
              <input
                id="room-name"
                className="text-input wide"
                type="text"
                value={roomName}
                onChange={(event) => setRoomName(event.target.value)}
                placeholder="Friday night mix"
                required
              />

              <p className="field-label spaced">Who can pick the next track?</p>
              <div className="mode-grid">
                {ACCESS_MODES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`mode-option ${mode === option.id ? 'active' : ''}`}
                    onClick={() => setMode(option.id)}
                  >
                    <span className="mode-icon">{option.icon}</span>
                    <span className="mode-label">{option.label}</span>
                    <span className="mode-desc">{option.description}</span>
                  </button>
                ))}
              </div>

              <button className="primary-btn wide" type="submit" disabled={creating || songs.length === 0}>
                {creating ? 'Creating...' : 'Create room'}
              </button>
              {songs.length === 0 && <p className="hint">Add at least one song before creating a room.</p>}
            </form>

            <form className="join-room-form" onSubmit={handleJoinRoom}>
              <label className="field-label spaced" htmlFor="join-code">Join with room code</label>
              <div className="input-row">
                <input
                  id="join-code"
                  className="text-input"
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value)}
                  placeholder="Room code"
                />
                <button className="ghost-btn" type="submit" disabled={joining || !joinCode.trim()}>
                  {joining ? 'Joining...' : 'Join'}
                </button>
              </div>
              {joinError && <p className="form-error" role="alert">{joinError}</p>}
            </form>

            <div className="room-summary">
              <div className="stat">
                <span className="stat-value">{songs.length || '-'}</span>
                <span className="stat-label">tracks in queue</span>
              </div>
              <div className="stat">
                <span className="stat-value">200-200</span>
                <span className="stat-label">dual video view</span>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
