import { getYouTubeId } from './utils'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000'
export const SESSION_KEY = 'synq_session'
let restoreSessionPromise = null

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeSession(session) {
  if (!session) localStorage.removeItem(SESSION_KEY)
  else localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const error = new Error(data.message || `Request failed (${res.status})`)
    error.status = res.status
    throw error
  }
  return data
}

function normalizeUser(user) {
  if (!user) return null
  const id = user.id || user._id
  return {
    id,
    email: user.email,
    name: user.name || user.email?.split('@')[0]?.replace(/[._-]/g, ' ') || 'Listener',
    playlist: Array.isArray(user.playlist) ? user.playlist : [],
  }
}

function songFromVideoId(id) {
  return {
    id,
    title: `YouTube track ${id}`,
    channel: 'YouTube',
    duration: '--:--',
  }
}

function sessionFromAuth(payload) {
  const user = normalizeUser(payload.user)
  const session = { refreshToken: payload.refreshToken, user }
  writeSession(session)
  return session
}

export function getStoredSession() {
  return readSession()
}

export function getRefreshToken() {
  return readSession()?.refreshToken || null
}

async function restoreStoredSession() {
  const session = readSession()
  if (!session?.refreshToken) return null
  try {
    const data = await request('/api/users/refresh-token', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    })
    let user = normalizeUser(data.user) || session.user
    if (user?.id) {
      try {
        user = await getUser(user.id)
      } catch {
        // keep the stored user if profile fetch fails
      }
    }
    const next = { refreshToken: data.refreshToken, user }
    writeSession(next)
    return next
  } catch (error) {
    const currentSession = readSession()
    if (currentSession?.refreshToken !== session.refreshToken) return currentSession
    if (error.status === 400 || error.status === 401) {
      writeSession(null)
      return null
    }
    return session
  }
}

export function restoreSession() {
  if (restoreSessionPromise) return restoreSessionPromise

  const refresh = () => restoreStoredSession()
  const lockManager = typeof navigator !== 'undefined' ? navigator.locks : null
  const refreshPromise = lockManager?.request
    ? lockManager.request('synq-session-refresh', refresh)
    : refresh()

  restoreSessionPromise = refreshPromise.finally(() => {
    restoreSessionPromise = null
  })
  return restoreSessionPromise
}

export async function login({ email, password }) {
  const data = await request('/api/users/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  return sessionFromAuth(data)
}

export async function signup({ email, password }) {
  const data = await request('/api/users/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  return sessionFromAuth(data)
}

export async function logout() {
  const session = readSession()
  try {
    if (session?.refreshToken) {
      await request('/api/users/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      })
    }
  } finally {
    writeSession(null)
  }
}

export async function getUser(userId) {
  const data = await request(`/api/users/${userId}`)
  return normalizeUser(data.user)
}

export async function fetchSongs(userId) {
  const user = await getUser(userId)
  return (user.playlist || []).map(songFromVideoId)
}

export async function addSong(userId, link) {
  const id = getYouTubeId(link)
  if (!id) throw new Error("That link doesn't sound like a YouTube song yet. Give it another try.")
  const data = await request(`/api/users/${userId}/youtube-link`, {
    method: 'POST',
    body: JSON.stringify({ link }),
  })
  const playlist = normalizeUser(data.user)?.playlist || []
  // ensure the added id is reflected even if server normalizes
  const videoId = data.videoId || id
  return { song: songFromVideoId(videoId), playlist: playlist.length ? playlist : [videoId] }
}

export async function removeSong(userId, videoId) {
  await request(`/api/users/${userId}/youtube-link/${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
  })
  return videoId
}

export async function createRoom({ hostUserId, playSource, name }) {
  const data = await request('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ hostUserId, playSource, name }),
  })
  return data
}

export async function getRoomHistory(userId) {
  let data
  try {
    data = await request(`/api/rooms/history?userId=${encodeURIComponent(userId)}`)
  } catch (error) {
    if (error.status === 404) {
      throw new Error('Your shared moments are taking a little breather. For now, the next one is only a song away.')
    }
    throw error
  }
  if (!Array.isArray(data.rooms)) {
    throw new Error('Your shared moments are taking a little breather. For now, the next one is only a song away.')
  }
  return data.rooms
}

export async function getRoom(roomCode) {
  const data = await request(`/api/rooms/${encodeURIComponent(roomCode)}`)
  return data.room
}
