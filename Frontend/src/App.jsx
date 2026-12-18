import { useCallback, useEffect, useState } from 'react'
import {
  addSong as apiAddSong,
  createRoom as apiCreateRoom,
  fetchSongs,
  getStoredSession,
  logout as apiLogout,
  removeSong as apiRemoveSong,
  restoreSession,
  SESSION_KEY,
} from './api'
import AuthScreen from './components/AuthScreen'
import Library from './components/Library'
import RoomView from './components/RoomView'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000'

export default function App() {
  const [session, setSession] = useState(() => getStoredSession())
  const [songs, setSongs] = useState([])
  const [roomSongs, setRoomSongs] = useState([])
  const [loadingSongs, setLoadingSongs] = useState(false)
  const [room, setRoom] = useState(null)

  const user = session?.user || null

  useEffect(() => {
    let active = true
    restoreSession().then((restored) => {
      if (!active) return
      setSession(restored)
    })
    return () => { active = false }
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

  function handleAuthenticated(nextSession) {
    setSession(nextSession)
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
        name: options.name || existing.roomCode,
        mode: existing.playSource === 'guest' ? 'guests' : (existing.playSource || 'host'),
        shareUrl: `${API_BASE}/room/${existing.roomCode}`,
        room: existing,
      })
      return
    }

    const data = await apiCreateRoom({ hostUserId: user.id, playSource: options.mode })
    setRoomSongs(songs)
    setRoom({
      code: data.room.roomCode,
      name: options.name || 'My room',
      mode: options.mode || 'host',
      shareUrl: data.shareUrl,
      room: data.room,
    })
  }

  async function handleLogout() {
    await apiLogout()
    setSession(null)
    setRoom(null)
    setSongs([])
    setRoomSongs([])
  }

  if (!session) return <AuthScreen onAuthenticated={handleAuthenticated} />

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
        onBack={() => setRoom(null)}
      />
    )
  }

  return (
    <Library
      user={user}
      songs={songs}
      loadingSongs={loadingSongs}
      onAddSong={handleAddSong}
      onDeleteSong={handleDeleteSong}
      onCreateRoom={handleCreateRoom}
      onLogout={handleLogout}
    />
  )
}
