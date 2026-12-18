const YOUTUBE_ID_PATTERNS = [
  /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([A-Za-z0-9_-]{11})/,
  /[?&]v=([A-Za-z0-9_-]{11})/,
]

export function getYouTubeId(value) {
  const input = String(value || '').trim()
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) return input

  for (const pattern of YOUTUBE_ID_PATTERNS) {
    const match = input.match(pattern)
    if (match) return match[1]
  }
  return null
}

export function thumbnailUrl(id) {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
}

export function formatTime(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function canPickTrack(mode, role) {
  if (mode === 'mix') return true
  if (mode === 'guests') return role === 'guest'
  return role === 'host'
}

export function makeRoomCode() {
  return Math.random().toString(36).slice(2, 6).toUpperCase()
}

export function displayName(user) {
  if (!user) return 'Listener'
  return user.name || user.email?.split('@')[0] || 'Listener'
}

export function durationInSeconds(value) {
  if (!value || !value.includes(':')) return 0
  const [minutes, seconds] = value.split(':').map(Number)
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return 0
  return minutes * 60 + seconds
}

export function toUserId(value) {
  if (!value) return ''
  if (typeof value === 'object') return String(value._id || value.id || '')
  return String(value)
}
