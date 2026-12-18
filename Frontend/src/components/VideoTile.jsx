import { forwardRef } from 'react'
import { thumbnailUrl } from '../utils'

const VideoTile = forwardRef(function VideoTile({ song, label, role, isPlaying }, ref) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const src = song
    ? `https://www.youtube-nocookie.com/embed/${song.id}?enablejsapi=1&origin=${encodeURIComponent(origin)}&controls=0&modestbranding=1&rel=0&playsinline=1&autoplay=0`
    : ''

  return (
    <div className="video-tile">
      <div className="video-label">
        <span className={`sync-dot ${isPlaying ? 'live' : ''}`} />
        {label}
        {isPlaying && <span className="live-pill">LIVE</span>}
      </div>
      <div className="video-frame">
        {song ? (
          <img className="video-poster" src={thumbnailUrl(song.id)} alt="" aria-hidden="true" />
        ) : null}
        {song ? (
          <iframe
            ref={ref}
            key={song.id}
            id={`youtube-player-${song.id}`}
            type="text/html"
            className="video-embed"
            src={src}
            title={`${label} YouTube player`}
            allow="autoplay; encrypted-media; picture-in-picture"
          />
        ) : (
          <div className="video-overlay">
            <span>▶</span>
            <small>No track yet</small>
          </div>
        )}
      </div>
      <div className="video-caption">{role}</div>
    </div>
  )
})

export default VideoTile
