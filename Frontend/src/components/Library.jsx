import { useState } from 'react'
import { getRoom } from '../api'
import { ACCESS_MODES } from '../constants'
import { displayName, thumbnailUrl } from '../utils'

function formatMomentDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'A past room'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

export default function Library({
  user,
  songs,
  loadingSongs,
  roomHistory,
  loadingHistory,
  historyError,
  onAddSong,
  onDeleteSong,
  onCreateRoom,
  onRefreshHistory,
  onLogout,
}) {
  const [link, setLink] = useState('')
  const [roomName, setRoomName] = useState('Late night listening')
  const [mode, setMode] = useState('host')
  const [joinCode, setJoinCode] = useState('')
  const [error, setError] = useState('')
  const [joinError, setJoinError] = useState('')
  const [adding, setAdding] = useState(false)
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState(false)
  const [openingRoomCode, setOpeningRoomCode] = useState('')
  const [historyActionError, setHistoryActionError] = useState('')

  async function handleAdd(event) {
    event.preventDefault()
    if (!link.trim()) return
    setError('')
    setAdding(true)
    try {
      await onAddSong(link)
      setLink('')
    } catch {
      setError("That song didn't make it into your playlist. Check the link and try again.")
    } finally {
      setAdding(false)
    }
  }

  async function handleCreateRoom(event) {
    event.preventDefault()
    setCreating(true)
    try {
      await onCreateRoom({ name: roomName.trim(), mode })
    } catch {
      setError("Your listening room couldn't open just yet. Please try again.")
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
      await onCreateRoom({
        name: roomDoc.name || `Room ${roomDoc.roomCode}`,
        mode: mappedMode,
        existing: roomDoc,
      })
    } catch {
      setJoinError("We couldn't find that room. Double-check the code and try again.")
    } finally {
      setJoining(false)
    }
  }

  async function handleRevisitMoment(moment) {
    setHistoryActionError('')
    setOpeningRoomCode(moment.roomCode)
    try {
      const roomDoc = await getRoom(moment.roomCode)
      const mappedMode = roomDoc.playSource === 'guest' ? 'guests' : (roomDoc.playSource || 'host')
      await onCreateRoom({
        name: roomDoc.name || moment.name || `Room ${roomDoc.roomCode}`,
        mode: mappedMode,
        existing: roomDoc,
      })
    } catch {
      setHistoryActionError('This room seems to have drifted out of reach. Try another memory or start a new one.')
      if (onRefreshHistory) void onRefreshHistory()
    } finally {
      setOpeningRoomCode('')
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
          <p className="eyebrow">YOUR LISTENING CORNER</p>
          <h1 className="page-title">A little space for your favorite songs.</h1>
          <p className="page-subtitle">Save a link. Start a room. Let the soundtrack find you both.</p>
        </div>

        <div className="library-grid">
          <div className="library-left-column">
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
                <p className="hint">Add a YouTube link to bring a favorite into your playlist.</p>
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

            <aside className="listening-note" aria-labelledby="listening-note-title">
              <div className="listening-note-art" aria-hidden="true">
                <span className="listening-vinyl"><i /></span>
                <span className="listening-note-heart">♡</span>
                <span className="listening-note-spark">✦</span>
              </div>
              <div className="listening-note-copy">
                <p className="eyebrow">A LITTLE LISTENING NOTE</p>
                <h2 id="listening-note-title">Some songs feel like a hug.</h2>
                <p>Keep one ready for the next time you miss them.</p>
              </div>
            </aside>

            <aside className="library-quote" aria-label="A little thought for your listening corner">
              <blockquote>Somewhere between your song and mine, the miles disappear.</blockquote>
              <p>A little thought for your person</p>
            </aside>
          </div>

          <section className="panel room-setup">
            <div className="panel-head">
              <div className="panel-heading">
                <span className="panel-icon" aria-hidden="true">◎</span>
                <div>
                  <h2 className="panel-title">Start a listening room</h2>
                  <p className="panel-subtitle">Invite your person and make a soundtrack together.</p>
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
                maxLength={60}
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
                <span className="stat-value">2</span>
                <span className="stat-label">listeners in sync</span>
              </div>
            </div>
          </section>
        </div>

        <section className="panel past-moments" aria-labelledby="past-moments-title">
          <div className="panel-head">
            <div className="panel-heading">
              <span className="panel-icon moments-icon" aria-hidden="true">♡</span>
              <div>
                <h2 className="panel-title" id="past-moments-title">Past beautiful moments</h2>
                <p className="panel-subtitle">Listening rooms you have made or shared with someone.</p>
              </div>
            </div>
            <span className="panel-badge">
              {historyError ? 'taking a breather' : `${roomHistory.length} ${roomHistory.length === 1 ? 'room' : 'rooms'}`}
            </span>
          </div>

          {historyError && (
            <div className="moments-empty" role="status">
              <span aria-hidden="true">♫</span>
              <p>{historyError}</p>
            </div>
          )}
          {historyActionError && <p className="form-error" role="alert">{historyActionError}</p>}
          {historyError ? null : loadingHistory ? (
            <p className="moments-empty">Gathering your shared rooms...</p>
          ) : roomHistory.length === 0 ? (
            <div className="moments-empty">
              <span aria-hidden="true">♫</span>
              <p>No shared rooms just yet. Your first little listening memory is waiting.</p>
            </div>
          ) : (
            <ul className="moments-list">
              {roomHistory.map((moment) => (
                <li className="moment-card" key={moment.roomCode}>
                  {moment.currentVideoId ? (
                    <img
                      className="moment-art"
                      src={thumbnailUrl(moment.currentVideoId)}
                      alt=""
                    />
                  ) : (
                    <span className="moment-art moment-art-empty" aria-hidden="true">♫</span>
                  )}
                  <div className="moment-copy">
                    <h3>{moment.name || 'A beautiful moment'}</h3>
                    <p>Room {moment.roomCode} <span aria-hidden="true">·</span> Started {formatMomentDate(moment.createdAt)}</p>
                    <span className="moment-status">
                      {moment.currentVideoId ? 'A soundtrack was shared here' : 'Ready for another song'}
                    </span>
                  </div>
                  <button
                    className="queue-action moment-open"
                    type="button"
                    disabled={Boolean(openingRoomCode)}
                    onClick={() => handleRevisitMoment(moment)}
                  >
                    {openingRoomCode === moment.roomCode ? 'Opening...' : 'Revisit room'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
