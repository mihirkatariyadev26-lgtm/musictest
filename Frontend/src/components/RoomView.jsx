import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { ACCESS_MODES } from '../constants'
import { canPickTrack, displayName, durationInSeconds, formatTime, thumbnailUrl, toUserId } from '../utils'
import {
  PLAYER_STATE,
  attachYouTubePlayer,
  getPlayerTime,
  pausePlayer,
  playPlayer,
  seekPlayer,
} from '../youtubePlayer'
import useRoomVoice from '../hooks/useRoomVoice'
import VideoTile from './VideoTile'

export default function RoomView({ room, songs, user, session, onAddSong, onDeleteSong, onRoomPlaylist, onBack }) {
  const [currentId, setCurrentId] = useState(room.room?.currentVideoId || songs[0]?.id || null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [mode, setMode] = useState(room.room?.playSource || room.mode || 'host')
  const [elapsed, setElapsed] = useState(0)
  const [playerReady, setPlayerReady] = useState(false)
  const [link, setLink] = useState('')
  const [addError, setAddError] = useState('')
  const [status, setStatus] = useState('Connecting...')
  const [participants, setParticipants] = useState([])
  const [playbackOrder, setPlaybackOrder] = useState(room.room?.playbackOrder || 'queue')
  const [chatMessages, setChatMessages] = useState([])
  const [chatText, setChatText] = useState('')

  const socketRef = useRef(null)
  const playerFrame = useRef(null)
  const playerRef = useRef(null)
  const barrierVideoRef = useRef(null)
  const reportedReadyRef = useRef(false)
  const elapsedRef = useRef(elapsed)
  const isPlayingRef = useRef(isPlaying)
  const currentIdRef = useRef(currentId)
  const leaderRef = useRef(false)

  elapsedRef.current = elapsed
  isPlayingRef.current = isPlaying
  currentIdRef.current = currentId

  const currentSong = songs.find((song) => song.id === currentId) || null
  const playSource = mode === 'guests' ? 'guest' : mode === 'mix' ? 'mix' : 'host'
  const hostId = toUserId(room.room?.host)
  const actualRole = toUserId(user?.id) === hostId ? 'host' : 'guest'
  const canPick = canPickTrack(mode, actualRole)
  const {
    activeTalker,
    attachSocket: attachVoiceSocket,
    enableVoicePlayback,
    isTransmitting,
    needsEnableVoice,
    remoteAudioRef,
    startPushToTalk,
    stopPushToTalk,
    voiceError,
    voiceReady,
    initiateConnection: initiateVoiceConnection,
  } = useRoomVoice({
    roomCode: room.code,
    userId: toUserId(user?.id),
    hostId,
    isPlaying,
  })
  const duration = durationInSeconds(currentSong?.duration)
  const progress = duration ? Math.min(100, (elapsed / duration) * 100) : ((elapsed % 120) / 120) * 100
  const shareUrl = room.shareUrl || ''

  const participantIds = useMemo(
    () => participants.map((participant) => toUserId(participant.userId)),
    [participants],
  )
  const isLeader = useMemo(() => {
    const userId = toUserId(user?.id)
    if (!userId) return false
    if (!participantIds.length) return userId === hostId
    if (participantIds.includes(hostId)) return userId === hostId
    return participantIds[0] === userId
  }, [participantIds, hostId, user?.id])
  leaderRef.current = isLeader

  const emitPlayback = useCallback((event, extra = {}) => {
    const socket = socketRef.current
    if (!socket?.connected) return
    const playerTime = getPlayerTime(playerRef.current)
    socket.emit(event, {
      roomCode: room.code,
      currentTime: Number.isFinite(playerTime) ? playerTime : elapsedRef.current,
      videoId: currentIdRef.current,
      ...extra,
    })
  }, [room.code])

  const broadcastState = useCallback((extra = {}) => {
    const socket = socketRef.current
    if (!socket?.connected || !currentIdRef.current) return
    const playerTime = getPlayerTime(playerRef.current)
    socket.emit('music:state', {
      roomCode: room.code,
      currentTime: Number.isFinite(playerTime) ? playerTime : elapsedRef.current,
      videoId: currentIdRef.current,
      isPlaying: isPlayingRef.current,
      ...extra,
    })
  }, [room.code])

  const emitNext = useCallback((reason, extra = {}) => {
    const socket = socketRef.current
    if (!socket?.connected) return
    const payload = {
      roomCode: room.code,
      reason,
      autoPlay: typeof extra.autoPlay === 'boolean' ? extra.autoPlay : isPlayingRef.current,
    }
    if (extra.videoId) payload.videoId = extra.videoId
    socket.emit('music:next', payload)
  }, [room.code])

  const applyRemoteCommand = useCallback((data, command) => {
    const func = command || data?.func || data?.command
    if (!func) return
    const baseTime = Number.isFinite(data.currentTime) ? data.currentTime : elapsedRef.current
    const latency = Number.isFinite(data.serverTime) ? Math.max(0, (Date.now() - data.serverTime) / 1000) : 0
    const targetTime = Math.max(0, baseTime + latency)

    if (func === 'playVideo' || func === 'pauseVideo') {
      seekPlayer(playerRef.current, targetTime)
      elapsedRef.current = targetTime
      setElapsed(targetTime)
      const playing = func === 'playVideo'
      isPlayingRef.current = playing
      setIsPlaying(playing)
      if (playing) playPlayer(playerRef.current)
      else pausePlayer(playerRef.current)
    }
  }, [])

  const applyRemoteSeek = useCallback((data) => {
    if (!Number.isFinite(data?.currentTime)) return
    const latency = Number.isFinite(data.serverTime) ? Math.max(0, (Date.now() - data.serverTime) / 1000) : 0
    const targetTime = Math.max(0, data.currentTime + latency)
    seekPlayer(playerRef.current, targetTime)
    elapsedRef.current = targetTime
    setElapsed(targetTime)
  }, [])

  const applySyncState = useCallback((data) => {
    const incomingId = data?.currentVideoId || data?.videoId
    if (incomingId && incomingId !== currentIdRef.current) {
      currentIdRef.current = incomingId
      setCurrentId(incomingId)
    }

    const playing = typeof data?.isPlaying === 'boolean' ? data.isPlaying : isPlayingRef.current
    const baseTime = Number.isFinite(data?.currentTime) ? data.currentTime : elapsedRef.current
    const latency = playing && Number.isFinite(data?.serverTime)
      ? Math.max(0, (Date.now() - data.serverTime) / 1000)
      : 0
    const targetTime = Math.max(0, baseTime + latency)

    elapsedRef.current = targetTime
    isPlayingRef.current = playing
    setElapsed(targetTime)
    setIsPlaying(playing)

    const playerTime = getPlayerTime(playerRef.current)
    if (!Number.isFinite(playerTime) || Math.abs(playerTime - targetTime) > 1.25) {
      seekPlayer(playerRef.current, targetTime)
    }
    if (playing) playPlayer(playerRef.current)
    else pausePlayer(playerRef.current)
  }, [])

  const handlePlayerStateChange = useCallback((event) => {
    const state = event?.data
    const player = event?.target || playerRef.current

    if (state === PLAYER_STATE.PLAYING) {
      const targetVideoId = barrierVideoRef.current
      const actualVideoId = player?.getVideoData?.()?.video_id
      if (targetVideoId && actualVideoId === targetVideoId) {
        isPlayingRef.current = true
        setIsPlaying(true)
        if (!reportedReadyRef.current) {
          reportedReadyRef.current = true
          seekPlayer(player, 0)
          pausePlayer(player)
          socketRef.current?.emit('music:user-ready', {
            roomCode: room.code,
            videoId: targetVideoId,
          })
        }
        return
      }
      const playerTime = getPlayerTime(player)
      isPlayingRef.current = true
      setIsPlaying(true)
      if (Number.isFinite(playerTime)) {
        elapsedRef.current = playerTime
        setElapsed(playerTime)
      }
      if (leaderRef.current) broadcastState()
      return
    }

    if (state === PLAYER_STATE.PAUSED) {
      if (barrierVideoRef.current && reportedReadyRef.current) return
      isPlayingRef.current = false
      setIsPlaying(false)
      if (leaderRef.current) broadcastState()
      return
    }

    if (state === PLAYER_STATE.ENDED && leaderRef.current) {
      emitNext('ended', { autoPlay: true })
    }
  }, [broadcastState, emitNext, room.code])

  useEffect(() => {
    if (!session?.refreshToken) {
      setStatus('Not connected - missing session')
      return undefined
    }

    const socket = io(import.meta.env.VITE_API_URL || 'http://localhost:5000', {
      auth: { refreshToken: session.refreshToken },
      reconnection: true,
    })
    socketRef.current = socket
    const detachVoiceSocket = attachVoiceSocket(socket)

    socket.on('connect', () => {
      setStatus('Connected')
      socket.emit('room:join', { roomCode: room.code })
    })
    socket.on('disconnect', () => setStatus('Disconnected - retrying'))
    socket.on('connect_error', (err) => setStatus(`Connection failed: ${err.message}`))
    socket.on('room:error', (data) => setStatus(data?.message || 'Room error'))
    socket.on('room:full', () => setStatus('Room is full (max 2 listeners)'))

    socket.on('room:joined', (data) => {
      setStatus('Connected')
      setParticipants(data.participants || [])
      if (data.room?.playSource) setMode(data.room.playSource === 'guest' ? 'guests' : data.room.playSource)
      setPlaybackOrder(data.room?.playbackOrder || 'queue')
      const roomPlaylist = data.room?.roomPlaylist || data.room?.mixPlaylist || []
      if (roomPlaylist.length) onRoomPlaylist?.(roomPlaylist)
      if (data.room?.currentVideoId) {
        currentIdRef.current = data.room.currentVideoId
        setCurrentId(data.room.currentVideoId)
      }
      // Ask whoever is already in the room for the current playback position.
      socket.emit('music:sync-request', { roomCode: room.code })
      const isHost = toUserId(data.room?.host) === toUserId(user?.id)
      if (isHost && (data.participants || []).length > 1) initiateVoiceConnection()
    })
    socket.on('room:user-joined', (data) => {
      setParticipants(data.participants || [])
      const roomPlaylist = data.room?.roomPlaylist || data.room?.mixPlaylist || []
      if (roomPlaylist.length) onRoomPlaylist?.(roomPlaylist)
      if (leaderRef.current) broadcastState({ force: true })
      if (toUserId(room.room?.host) === toUserId(user?.id) && (data.participants || []).length > 1) {
        initiateVoiceConnection()
      }
    })
    socket.on('room:user-left', (data) => setParticipants(data.participants || []))
    socket.on('room:playlist', (data) => {
      const roomPlaylist = data.playlist || data.room?.roomPlaylist || []
      onRoomPlaylist?.(roomPlaylist)
    })
    socket.on('room:play-source-changed', (data) => {
      if (data.by === user?.id) return
      setMode(data.playSource === 'guest' ? 'guests' : data.playSource)
    })
    socket.on('room:playback-order-changed', (data) => {
      if (['queue', 'shuffle', 'repeat'].includes(data.playbackOrder)) {
        setPlaybackOrder(data.playbackOrder)
      }
    })
    socket.on('chat:message', (message) => {
      setChatMessages((current) => [...current, message].slice(-100))
    })

    socket.on('music:track-selected', (data) => {
      if (!data?.videoId) return
      const isSameTrack = data.videoId === currentIdRef.current
      barrierVideoRef.current = data.autoPlay ? data.videoId : null
      reportedReadyRef.current = false
      currentIdRef.current = data.videoId
      setCurrentId(data.videoId)
      const startAt = Number.isFinite(data.currentTime) ? data.currentTime : 0
      elapsedRef.current = startAt
      setElapsed(startAt)
      const playing = typeof data.autoPlay === 'boolean' ? data.autoPlay : isPlayingRef.current
      isPlayingRef.current = playing
      setIsPlaying(playing)
      if (isSameTrack && data.autoPlay) {
        seekPlayer(playerRef.current, 0)
        playPlayer(playerRef.current)
      }
    })
    socket.on('music:start-together', (data) => {
      if (data.videoId !== currentIdRef.current) return
      barrierVideoRef.current = null
      reportedReadyRef.current = false
      isPlayingRef.current = true
      setIsPlaying(true)
      playPlayer(playerRef.current)
    })
    socket.on('music:play', (data) => {
      if (data.from !== user?.id) applyRemoteCommand(data, 'playVideo')
    })
    socket.on('music:pause', (data) => {
      if (data.from !== user?.id) applyRemoteCommand(data, 'pauseVideo')
    })
    socket.on('music:seek', (data) => { if (data.from !== user?.id) applyRemoteSeek(data) })
    socket.on('music:state', (data) => {
      if (data.from === user?.id || leaderRef.current) return
      applySyncState(data)
    })
    socket.on('music:sync-request', (data) => {
      if (data.from === user?.id || !leaderRef.current) return
      broadcastState({ force: true })
    })

    return () => {
      stopPushToTalk()
      detachVoiceSocket()
      socket.emit('room:leave', { roomCode: room.code })
      socket.disconnect()
      socketRef.current = null
    }
  }, [
    room.code,
    room.room?.host,
    session?.refreshToken,
    user?.id,
    attachVoiceSocket,
    applyRemoteCommand,
    applyRemoteSeek,
    applySyncState,
    broadcastState,
    onRoomPlaylist,
    initiateVoiceConnection,
    stopPushToTalk,
  ])

  useEffect(() => {
    try {
      playerRef.current?.setVolume(activeTalker ? 40 : 100)
    } catch {
      // The player can be between tracks while the PTT state changes.
    }
  }, [activeTalker, currentId, playerReady])

  useEffect(() => {
    if (!currentId || !playerFrame.current) return undefined
    let disposed = false
    setPlayerReady(false)

    attachYouTubePlayer(playerFrame.current, {
      onReady: (event) => {
        if (disposed) return
        const player = event.target || playerRef.current
        playerRef.current = player
        setPlayerReady(true)
        seekPlayer(player, elapsedRef.current)
        if (isPlayingRef.current) playPlayer(player)
        else pausePlayer(player)
      },
      onStateChange: (event) => {
        if (!disposed) handlePlayerStateChange(event)
      },
    }).then((player) => {
      if (!disposed) playerRef.current = player
    }).catch(() => {
      if (!disposed) setStatus('YouTube player unavailable')
    })

    return () => {
      disposed = true
      playerRef.current = null
    }
  }, [currentId, handlePlayerStateChange])

  useEffect(() => {
    if (!isPlaying || !playerReady) return undefined
    const timer = setInterval(() => {
      const playerTime = getPlayerTime(playerRef.current)
      if (!Number.isFinite(playerTime)) return
      elapsedRef.current = playerTime
      setElapsed(playerTime)
    }, 500)
    return () => clearInterval(timer)
  }, [isPlaying, playerReady])

  useEffect(() => {
    if (!isLeader || !currentId) return undefined
    const timer = setInterval(() => broadcastState(), 2000)
    return () => clearInterval(timer)
  }, [isLeader, currentId, broadcastState])

  function togglePlay() {
    const next = !isPlaying
    if (!next) {
      barrierVideoRef.current = null
      reportedReadyRef.current = false
    }
    isPlayingRef.current = next
    setIsPlaying(next)
    if (next) playPlayer(playerRef.current)
    else pausePlayer(playerRef.current)
    emitPlayback(next ? 'music:play' : 'music:pause')
  }

  function selectSong(id) {
    if (!canPick) return
    currentIdRef.current = id
    setCurrentId(id)
    elapsedRef.current = 0
    setElapsed(0)
    emitNext('manual', { videoId: id, autoPlay: isPlayingRef.current })
  }

  function playNext() {
    if (songs.length === 0) return
    emitNext('next', { autoPlay: isPlayingRef.current })
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    const nextSource = nextMode === 'guests' ? 'guest' : nextMode === 'mix' ? 'mix' : 'host'
    socketRef.current?.emit('room:play-source', { roomCode: room.code, playSource: nextSource })
  }

  function changePlaybackOrder(nextOrder) {
    setPlaybackOrder(nextOrder)
    socketRef.current?.emit('room:playback-order', {
      roomCode: room.code,
      playbackOrder: nextOrder,
    })
  }

  function handleChatSubmit(event) {
    event.preventDefault()
    const text = chatText.trim()
    if (!text || !socketRef.current?.connected) return
    socketRef.current.emit('chat:send', { roomCode: room.code, text })
    setChatText('')
  }

  function handleMicKeyDown(event) {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault()
      startPushToTalk()
    }
  }

  function handleMicKeyUp(event) {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      stopPushToTalk()
    }
  }

  async function handleAdd(event) {
    event.preventDefault()
    if (!link.trim()) return
    setAddError('')
    try {
      const song = await onAddSong(link)
      if (!currentId) {
        currentIdRef.current = song.id
        setCurrentId(song.id)
        if (canPick) emitNext('manual', { videoId: song.id, autoPlay: false })
      }
      socketRef.current?.emit('playlist:add', { roomCode: room.code, videoId: song.id })
      setLink('')
    } catch (err) {
      setAddError(err.message)
    }
  }

  async function handleDelete(id) {
    try {
      await onDeleteSong(id)
      socketRef.current?.emit('playlist:remove', { roomCode: room.code, videoId: id })
      if (id === currentId) {
        const next = songs.find((song) => song.id !== id)
        if (next) {
          currentIdRef.current = next.id
          setCurrentId(next.id)
          elapsedRef.current = 0
          setElapsed(0)
          emitNext('manual', { videoId: next.id, autoPlay: isPlayingRef.current })
        } else {
          currentIdRef.current = null
          setCurrentId(null)
          elapsedRef.current = 0
          setElapsed(0)
          isPlayingRef.current = false
          setIsPlaying(false)
        }
      }
    } catch (err) {
      setAddError(err.message)
    }
  }

  const participantCount = useMemo(() => participants.length, [participants])

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand-mark small">S</span>
          <span className="brand-name">synq</span>
          <span className="topbar-divider" />
          <button className="ghost-btn compact" type="button" onClick={onBack}>Library</button>
        </div>
        <div className="topbar-right">
          <span className={`sync-badge ${status === 'Connected' ? 'live' : ''}`}>
            <span className="sync-dot" />
            {status}
          </span>
          <span className="role-switch-label">{participantCount} in room</span>
          <span className="avatar">{displayName(user).slice(0, 1).toUpperCase()}</span>
        </div>
      </header>

      <main className="room">
        <div className="room-header">
          <div>
            <p className="eyebrow">LISTENING ROOM</p>
            <h1 className="page-title">{room.name}</h1>
            <p className="page-subtitle">
              Room code <span className="room-code">{room.code}</span> &middot;
              Invite: {shareUrl || 'available after create'} &middot;
              Role: <strong>{actualRole}</strong>
            </p>
          </div>
          <span className={`sync-badge ${isPlaying ? 'live' : ''}`}>
            <span className="sync-dot" />
            {isPlaying ? 'Auto-syncing' : 'Paused - auto-sync ready'}
          </span>
        </div>

        <div className="room-layout">
          <section className="stage">
            <div className="stage-head">
              <h2 className="panel-title">Now playing together</h2>
              <span className="panel-subtitle">One shared player. Playback and queue sync automatically.</span>
            </div>

            <div className="video-grid single-video">
              <VideoTile
                song={currentSong}
                label="Shared player"
                role="Everyone listens here"
                isPlaying={isPlaying}
                ref={playerFrame}
              />
            </div>

            <div className={`now-playing ${isPlaying ? 'playing' : ''}`}>
              {currentSong ? (
                <img className="np-art" src={thumbnailUrl(currentSong.id)} alt="" />
              ) : (
                <div className="np-art placeholder">S</div>
              )}
              <div className="np-info">
                <span className="np-title">{currentSong?.title || 'Nothing queued'}</span>
                <span className="np-channel">{currentSong?.channel || 'Add a song to begin'}</span>
              </div>
              <div className="playback">
                <div className="progress" aria-label="Playback progress">
                  <div className="progress-fill" style={{ width: `${progress}%` }} />
                </div>
                <div className="time-row">
                  <span>{formatTime(elapsed)}</span>
                  <span>{currentSong?.duration || '--:--'}</span>
                </div>
              </div>
              <div className="controls">
                <button className="control-btn primary" type="button" onClick={togglePlay} disabled={!currentSong}>
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button className="control-btn" type="button" onClick={playNext} disabled={songs.length === 0} title="Next track">
                  Next
                </button>
                <button
                  className={`control-btn ptt-button ${isTransmitting ? 'active' : ''}`}
                  type="button"
                  aria-label={isTransmitting ? 'Speaking. Release to stop.' : 'Hold to talk'}
                  aria-pressed={isTransmitting}
                  disabled={!voiceReady || Boolean(activeTalker && activeTalker !== user?.id)}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    startPushToTalk()
                  }}
                  onPointerUp={stopPushToTalk}
                  onPointerCancel={stopPushToTalk}
                  onLostPointerCapture={stopPushToTalk}
                  onKeyDown={handleMicKeyDown}
                  onKeyUp={handleMicKeyUp}
                  onBlur={stopPushToTalk}
                  title={
                    activeTalker && activeTalker !== user?.id
                      ? 'Someone else is speaking'
                      : voiceReady ? 'Hold to talk' : 'Connecting voice...'
                  }
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="9" y="2" width="6" height="13" rx="3" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8" />
                  </svg>
                  {isTransmitting ? 'Speaking' : 'Talk'}
                </button>
              </div>
            </div>
            <p className="permission-note" role="status">
              {voiceReady
                ? 'Voice connected. Hold the mic button to talk.'
                : voiceError
                  ? 'Voice connection needs attention; see the message below.'
                  : participantCount < 2
                    ? 'Voice connects when both listeners join.'
                    : 'Connecting to the other listener...'}
            </p>

            <div className="mode-bar playback-order-bar">
              <span className="mode-bar-label">Playback order</span>
              <div className="mode-pills">
                {[
                  ['queue', 'Queue'],
                  ['shuffle', 'Shuffle'],
                  ['repeat', 'Repeat'],
                ].map(([order, label]) => (
                  <button
                    key={order}
                    type="button"
                    className={`mode-pill ${playbackOrder === order ? 'active' : ''}`}
                    onClick={() => changePlaybackOrder(order)}
                    aria-pressed={playbackOrder === order}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {activeTalker && (
                <span className="permission-note">
                  {activeTalker === user?.id ? 'You are live' : 'Live voice'}
                  {isPlaying ? '; music 40%, voice 60%.' : '; voice 100% while music is paused.'}
                </span>
              )}
            </div>

            <div className="mode-bar">
              <span className="mode-bar-label">Track selection</span>
              <div className="mode-pills">
                {ACCESS_MODES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`mode-pill ${mode === option.id ? 'active' : ''}`}
                    disabled={actualRole !== 'host'}
                    onClick={() => changeMode(option.id)}
                    title={option.description}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {!canPick && <span className="permission-note">Guests can't pick tracks in this mode.</span>}
            </div>
            <audio ref={remoteAudioRef} className="voice-audio" autoPlay playsInline />
            {voiceError && (
              <div className="voice-notice" role="status">
                <span>{voiceError}</span>
                {needsEnableVoice && (
                  <button className="queue-action" type="button" onClick={enableVoicePlayback}>Enable voice</button>
                )}
              </div>
            )}
          </section>

          <aside className="room-sidebar">
            <section className="queue-panel">
              <div className="queue-head">
                <div>
                  <h2 className="panel-title">Shared room playlist</h2>
                  <p className="panel-subtitle">
                    {songs.length} tracks &middot; combined from both listeners &middot; {playSource} source
                  </p>
                </div>
              </div>

              <form className="queue-add" onSubmit={handleAdd}>
                <input
                  className="text-input"
                  type="url"
                  value={link}
                  onChange={(event) => setLink(event.target.value)}
                  placeholder="Add YouTube link..."
                />
                <button className="icon-btn add" type="submit" disabled={!link.trim()} aria-label="Add song">+</button>
                {addError && <p className="form-error" role="alert">{addError}</p>}
              </form>

              <ul className="queue-list">
                {songs.length === 0 && <li className="queue-empty">No tracks yet. Add a link above.</li>}
                {songs.map((song, index) => {
                  const active = song.id === currentId
                  return (
                    <li key={song.id} className={`queue-row ${active ? 'active' : ''}`}>
                      <span className="queue-index">
                        {active && isPlaying ? (
                          <span className="equalizer" aria-label="Playing"><i /><i /><i /></span>
                        ) : String(index + 1).padStart(2, '0')}
                      </span>
                      <img className="queue-thumb" src={thumbnailUrl(song.id)} alt="" />
                      <div className="queue-info">
                        <span className="queue-title">{song.title}</span>
                        <span className="queue-sub">{song.channel} &middot; {song.duration}</span>
                      </div>
                      <div className="queue-actions">
                        <button
                          className="queue-action"
                          type="button"
                          disabled={!canPick || active}
                          onClick={() => selectSong(song.id)}
                          title={canPick ? 'Play this track' : 'Track selection is locked for guests'}
                        >
                          {active ? 'Playing' : 'Pick'}
                        </button>
                        <button
                          className="queue-remove"
                          type="button"
                          onClick={() => handleDelete(song.id)}
                          aria-label={`Remove ${song.title}`}
                        >
                          x
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="chat-panel">
              <div className="queue-head">
                <div>
                  <h2 className="panel-title">Room chat</h2>
                  <p className="panel-subtitle">Messages are visible to listeners currently in this room.</p>
                </div>
              </div>
              <ol className="chat-messages" aria-live="polite">
                {chatMessages.length === 0 && (
                  <li className="chat-empty">No messages yet. Say hello!</li>
                )}
                {chatMessages.map((message, index) => (
                  <li className={`chat-message ${message.userId === user?.id ? 'own' : ''}`} key={`${message.sentAt}-${index}`}>
                    <div className="chat-message-head">
                      <strong>{message.name}</strong>
                      <time dateTime={new Date(message.sentAt).toISOString()}>
                        {new Date(message.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </time>
                    </div>
                    <p>{message.text}</p>
                  </li>
                ))}
              </ol>
              <form className="chat-form" onSubmit={handleChatSubmit}>
                <input
                  className="text-input"
                  type="text"
                  value={chatText}
                  onChange={(event) => setChatText(event.target.value.slice(0, 1000))}
                  placeholder="Write a message..."
                  aria-label="Chat message"
                  maxLength={1000}
                />
                <button className="queue-action" type="submit" disabled={!chatText.trim() || status !== 'Connected'}>
                  Send
                </button>
              </form>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
