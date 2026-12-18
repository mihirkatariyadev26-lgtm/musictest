const API_URL = 'https://www.youtube.com/iframe_api'

let apiPromise = null

export const PLAYER_STATE = {
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
}

export function loadYouTubeApi() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube API requires a browser'))
  }

  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiPromise) return apiPromise

  apiPromise = new Promise((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = (...args) => {
      if (typeof previousReady === 'function') previousReady(...args)
      resolve(window.YT)
    }

    if (document.querySelector('script[data-youtube-iframe-api="true"]')) return

    const script = document.createElement('script')
    script.src = API_URL
    script.async = true
    script.dataset.youtubeIframeApi = 'true'
    script.onerror = () => {
      apiPromise = null
      reject(new Error('Failed to load YouTube player API'))
    }
    document.head.appendChild(script)
  })

  return apiPromise
}

export async function attachYouTubePlayer(iframe, events = {}) {
  const YT = await loadYouTubeApi()
  return new YT.Player(iframe, { events })
}

export function getPlayerTime(player) {
  try {
    const time = player?.getCurrentTime?.()
    return typeof time === 'number' && Number.isFinite(time) ? time : null
  } catch {
    return null
  }
}

export function playPlayer(player) {
  try {
    player?.playVideo?.()
  } catch {
    // Player may not be ready yet; the next state broadcast will retry.
  }
}

export function pausePlayer(player) {
  try {
    player?.pauseVideo?.()
  } catch {
    // Player may not be ready yet; the next state broadcast will retry.
  }
}

export function seekPlayer(player, seconds) {
  try {
    if (!Number.isFinite(seconds)) return
    player?.seekTo?.(Math.max(0, seconds), true)
  } catch {
    // Player may not be ready yet; the next state broadcast will retry.
  }
}
