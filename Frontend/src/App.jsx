import { useCallback, useEffect, useRef, useState } from 'react'
import {
  addSong as apiAddSong,
  createRoom as apiCreateRoom,
  fetchSongs,
  getStoredSession,
  getRoomHistory,
  logout as apiLogout,
  removeSong as apiRemoveSong,
  restoreSession,
  SESSION_KEY,
} from './api'
import AuthScreen from './components/AuthScreen'
import LandingPage from './components/LandingPage'
import Library from './components/Library'
import RoomView from './components/RoomView'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000'

export default function App() {
  const [session, setSession] = useState(() => getStoredSession())
  const [songs, setSongs] = useState([])
  const [roomSongs, setRoomSongs] = useState([])
  const [loadingSongs, setLoadingSongs] = useState(false)
  const [roomHistory, setRoomHistory] = useState([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [room, setRoom] = useState(null)
  const [authMode, setAuthMode] = useState(null)
  const [hasEnteredApp, setHasEnteredApp] = useState(false)
  const historyRequestRef = useRef(0)

  const user = session?.user || null

  useEffect(() => {
    let active = true
    restoreSession().then((restored) => {
      if (!active) return
      setSession(restored)
    })
    return () => { active = false }
  }, [])

  const loadRoomHistory = useCallback(async (userId) => {
    const requestId = ++historyRequestRef.current
    if (!userId) {
      setRoomHistory([])
      setHistoryError('')
      setLoadingHistory(false)
      return
    }

    setLoadingHistory(true)
    setHistoryError('')
    try {
      const history = await getRoomHistory(userId)
      if (requestId !== historyRequestRef.current) return
      setRoomHistory(history)
    } catch {
      if (requestId !== historyRequestRef.current) return
      setRoomHistory([])
      setHistoryError('Your shared moments are taking a little breather. For now, the next one is only a song away.')
    } finally {
      if (requestId === historyRequestRef.current) setLoadingHistory(false)
    }
  }, [])

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === SESSION_KEY) setSession(getStoredSession())
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const loadSongs = useCallback(async (userId) => {
    setLoadingSongs(true)
    try {
      const data = await fetchSongs(userId)
      setSongs(data)
    } catch {
      setSongs([])
    } finally {
      setLoadingSongs(false)
    }
  }, [])

  useEffect(() => {
    if (!user?.id) {
      setSongs([])
      return
    }
    loadSongs(user.id)
  }, [user?.id, loadSongs])

  useEffect(() => {
    void loadRoomHistory(user?.id)
  }, [user?.id, loadRoomHistory])

  function handleAuthenticated(nextSession) {
    setAuthMode(null)
    setSession(nextSession)
  }

  function handleLandingAction(mode) {
    setHasEnteredApp(true)
    setAuthMode(session ? null : mode)
  }

  function handleBackToHome() {
    setAuthMode(null)
    setHasEnteredApp(false)
  }

  const replaceSongsFromRoom = useCallback((videoIds) => {
    if (!Array.isArray(videoIds)) return
    setRoomSongs(videoIds.map((id) => ({
      id,
      title: `YouTube track ${id}`,
      channel: 'YouTube',
      duration: '--:--',
    })))
  }, [])

  async function handleAddSong(link) {
    if (!user?.id) throw new Error('Not logged in')
    const { song } = await apiAddSong(user.id, link)
    setSongs((previous) => (
      previous.some((existing) => existing.id === song.id) ? previous : [...previous, song]
    ))
    return song
  }

  async function handleDeleteSong(id) {
    if (!user?.id) return
    await apiRemoveSong(user.id, id)
    setSongs((previous) => previous.filter((song) => song.id !== id))
  }

  async function handleCreateRoom(options) {
    if (!user?.id) return
    if (options.existing) {
      const existing = options.existing
      setRoomSongs(songs)
      setRoom({
        code: existing.roomCode,
        name: options.name || existing.name || existing.roomCode,
        mode: existing.playSource === 'guest' ? 'guests' : (existing.playSource || 'host'),
        shareUrl: `${API_BASE}/room/${existing.roomCode}`,
        room: existing,
      })
      return
    }

    const data = await apiCreateRoom({
      hostUserId: user.id,
      playSource: options.mode,
      name: options.name,
    })
    setRoomSongs(songs)
    setRoom({
      code: data.room.roomCode,
      name: data.room.name || options.name || 'My room',
      mode: options.mode || 'host',
      shareUrl: data.shareUrl,
      room: data.room,
    })
  }

  async function handleLogout() {
    await apiLogout()
    setAuthMode(null)
    setSession(null)
    setHasEnteredApp(false)
    setRoom(null)
    setSongs([])
    setRoomSongs([])
  }

  const landingPage = (
    <LandingPage
      onStartListening={() => handleLandingAction('signup')}
      onLogIn={() => handleLandingAction('login')}
    />
  )

  if (!hasEnteredApp) return landingPage

  if (!session && authMode) {
    return (
      <AuthScreen
        initialMode={authMode}
        onAuthenticated={handleAuthenticated}
        onBackToHome={handleBackToHome}
      />
    )
  }

  if (!session) return landingPage

  if (room) {
    return (
      <RoomView
        room={room}
        songs={roomSongs}
        user={user}
        session={session}
        onAddSong={handleAddSong}
        onDeleteSong={handleDeleteSong}
        onRoomPlaylist={replaceSongsFromRoom}
        onBack={() => {
          setRoom(null)
          void loadRoomHistory(user?.id)
        }}
      />
    )
  }

  return (
    <Library
      user={user}
      songs={songs}
      loadingSongs={loadingSongs}
      roomHistory={roomHistory}
      loadingHistory={loadingHistory}
      historyError={historyError}
      onAddSong={handleAddSong}
      onDeleteSong={handleDeleteSong}
      onCreateRoom={handleCreateRoom}
      onRefreshHistory={() => loadRoomHistory(user?.id)}
      onLogout={handleLogout}
    />
  )
}
