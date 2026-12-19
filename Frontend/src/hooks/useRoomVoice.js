import { useCallback, useEffect, useRef, useState } from 'react'

const AUTOPLAY_ERROR = 'Tap Enable voice to hear the other listener.'

export default function useRoomVoice({ roomCode, userId, isPlaying }) {
  const [activeTalker, setActiveTalker] = useState(null)
  const [isTransmitting, setIsTransmitting] = useState(false)
  const [voiceReady, setVoiceReady] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [voiceConnectionStatus, setVoiceConnectionStatus] = useState('Waiting for the second listener...')
  const [needsEnableVoice, setNeedsEnableVoice] = useState(false)

  const socketRef = useRef(null)
  const iceServersRef = useRef([{ urls: 'stun:stun.l.google.com:19302' }])
  const iceServersReadyRef = useRef(false)
  const connectionRef = useRef(null)
  const senderRef = useRef(null)
  const microphoneRef = useRef(null)
  const remoteAudioRef = useRef(null)
  const pendingCandidatesRef = useRef([])
  const pendingOfferRef = useRef(null)
  const offerMadeRef = useRef(false)
  const offerInProgressRef = useRef(false)
  const pressedRef = useRef(false)
  const pendingStartRef = useRef(false)
  const transmittingRef = useRef(false)
  const activeTalkerRef = useRef(null)
  const activeRequestRef = useRef(null)
  const currentRequestRef = useRef(null)
  const pressSequenceRef = useRef(0)
  const isPlayingRef = useRef(isPlaying)
  const userIdRef = useRef(userId)
  const voiceReadyRef = useRef(voiceReady)

  isPlayingRef.current = isPlaying
  userIdRef.current = userId
  voiceReadyRef.current = voiceReady

  const setTalker = useCallback((talker) => {
    activeTalkerRef.current = talker
    setActiveTalker(talker)
  }, [])

  const closeConnection = useCallback(() => {
    const connection = connectionRef.current
    if (connection) {
      connection.onicecandidate = null
      connection.ontrack = null
      connection.onconnectionstatechange = null
      connection.close()
    }
    connectionRef.current = null
    senderRef.current = null
    pendingCandidatesRef.current = []
    pendingOfferRef.current = null
    offerMadeRef.current = false
    offerInProgressRef.current = false
    setVoiceReady(false)
    if (remoteAudioRef.current) {
      remoteAudioRef.current.pause()
      remoteAudioRef.current.srcObject = null
    }
  }, [])

  const ensureConnection = useCallback((createAudioSender = false) => {
    let connection = connectionRef.current
    if (!connection) {
      if (typeof window.RTCPeerConnection !== 'function') {
        throw new Error('This browser does not support WebRTC voice')
      }

      connection = new window.RTCPeerConnection({
        iceServers: iceServersRef.current,
      })
      connection.onicecandidate = (event) => {
        if (event.candidate) {
          socketRef.current?.emit('webrtc:ice-candidate', {
            roomCode,
            candidate: event.candidate,
          })
        }
      }
      connection.ontrack = (event) => {
        const audio = remoteAudioRef.current
        if (!audio) return
        audio.srcObject = event.streams[0] || new window.MediaStream([event.track])
        audio.volume = isPlayingRef.current ? 0.6 : 1
        audio.play().then(() => {
          setNeedsEnableVoice(false)
          setVoiceError((current) => current === AUTOPLAY_ERROR ? '' : current)
        }).catch(() => {
          setNeedsEnableVoice(true)
          setVoiceError(AUTOPLAY_ERROR)
        })
      }
      connection.onconnectionstatechange = () => {
        if (connectionRef.current !== connection) return
        if (connection.connectionState === 'connected') {
          setVoiceReady(true)
          setVoiceError('')
          setVoiceConnectionStatus('Voice connected. Hold the mic button to talk.')
        } else if (connection.connectionState === 'failed') {
          setVoiceReady(false)
          const hasTurn = iceServersRef.current.some(({ urls }) => (
            (Array.isArray(urls) ? urls : [urls]).some((url) => /^turns?:/i.test(url))
          ))
          const error = hasTurn
            ? 'Voice connection failed. Check the TURN server address, credentials, and firewall.'
            : 'Voice connection failed. Check that both listeners can connect directly; restrictive networks may need a relay.'
          setVoiceError(error)
          setVoiceConnectionStatus('The peer connection failed.')
        } else if (connection.connectionState === 'disconnected') {
          setVoiceReady(false)
          setVoiceError('Voice connection interrupted. Reconnecting...')
          setVoiceConnectionStatus('Voice connection interrupted; checking the network path...')
        } else if (connection.connectionState === 'connecting') {
          setVoiceConnectionStatus('Negotiated signaling; checking the network path...')
        }
      }
      connection.oniceconnectionstatechange = () => {
        if (connectionRef.current !== connection || voiceReadyRef.current) return
        if (connection.iceConnectionState === 'checking') {
          setVoiceConnectionStatus('Checking the direct network connection...')
        } else if (connection.iceConnectionState === 'failed') {
          setVoiceConnectionStatus('Network checks failed before voice could connect.')
        }
      }
      connectionRef.current = connection
    }

    if (createAudioSender && !senderRef.current) {
      const transceiver = connection.getTransceivers()
        .find((item) => item.receiver.track.kind === 'audio')
        || connection.addTransceiver('audio', { direction: 'sendrecv' })
      transceiver.direction = 'sendrecv'
      senderRef.current = transceiver.sender
    }
    return connection
  }, [roomCode])

  const addPendingCandidates = useCallback(async (connection) => {
    const candidates = pendingCandidatesRef.current.splice(0)
    await Promise.all(candidates.map((candidate) => connection.addIceCandidate(candidate)))
  }, [])

  const handleOffer = useCallback(async ({ offer, from } = {}) => {
    if (!offer || from === userIdRef.current) return
    if (!iceServersReadyRef.current) {
      pendingOfferRef.current = { offer, from }
      setVoiceConnectionStatus('Waiting for room voice settings before answering...')
      return
    }
    try {
      setVoiceConnectionStatus('Offer received; preparing an answer...')
      const connection = ensureConnection()
      await connection.setRemoteDescription(offer)
      const transceiver = connection.getTransceivers()
        .find((item) => item.mid !== null && item.receiver.track.kind === 'audio')
      if (!transceiver) throw new Error('The peer offer did not include an audio channel')
      transceiver.direction = 'sendrecv'
      senderRef.current = transceiver.sender
      await addPendingCandidates(connection)
      const answer = await connection.createAnswer()
      await connection.setLocalDescription(answer)
      setVoiceConnectionStatus('Answer sent; checking the network path...')
      const socket = socketRef.current
      socket?.timeout(5000).emit('webrtc:answer', {
        roomCode,
        answer: connection.localDescription,
      }, (error, response = {}) => {
        if (error || !response.accepted) {
          const message = error
            ? 'The room server did not confirm that it relayed the voice answer.'
            : response.reason || 'The room server rejected the voice answer.'
          setVoiceError(message)
          setVoiceConnectionStatus('Could not relay the voice answer.')
        }
      })
    } catch (error) {
      setVoiceError(error.message || 'Could not establish voice connection')
    }
  }, [addPendingCandidates, ensureConnection, roomCode])

  const handleAnswer = useCallback(async ({ answer, from } = {}) => {
    if (!answer || from === userIdRef.current) return
    try {
      const connection = connectionRef.current
      if (!connection) throw new Error('Voice connection is not initialized')
      setVoiceConnectionStatus('Answer received; checking the network path...')
      await connection.setRemoteDescription(answer)
      await addPendingCandidates(connection)
    } catch (error) {
      setVoiceError(error.message || 'Could not establish voice connection')
    }
  }, [addPendingCandidates])

  const handleCandidate = useCallback(async ({ candidate, from } = {}) => {
    if (!candidate || from === userIdRef.current) return
    if (!iceServersReadyRef.current) {
      pendingCandidatesRef.current.push(candidate)
      return
    }
    try {
      const connection = ensureConnection()
      if (connection.remoteDescription) {
        await connection.addIceCandidate(candidate)
      } else {
        pendingCandidatesRef.current.push(candidate)
      }
    } catch (error) {
      setVoiceError(error.message || 'Could not connect voice')
    }
  }, [ensureConnection])

  const handleTalkerState = useCallback(({ userId: talkerId, active, requestId } = {}) => {
    if (!talkerId) return
    if (active) {
      activeRequestRef.current = requestId || null
      setTalker(talkerId)
      return
    }

    if (
      activeTalkerRef.current === talkerId
      && (!requestId || !activeRequestRef.current || activeRequestRef.current === requestId)
    ) {
      activeRequestRef.current = null
      setTalker(null)
    }
    if (
      talkerId === userIdRef.current
      && (!requestId || !currentRequestRef.current || currentRequestRef.current === requestId)
    ) {
      pressedRef.current = false
      pendingStartRef.current = false
      transmittingRef.current = false
      currentRequestRef.current = null
      pressSequenceRef.current += 1
      microphoneRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = false
      })
      setIsTransmitting(false)
    }
  }, [setTalker])

  const initiateConnection = useCallback(async () => {
    const socket = socketRef.current
    if (!socket?.connected || offerMadeRef.current || offerInProgressRef.current) return

    let connection
    try {
      connection = ensureConnection(true)
      if (connection.signalingState !== 'stable') return
      offerInProgressRef.current = true
      setVoiceConnectionStatus('Creating a voice offer...')
      const offer = await connection.createOffer()
      await connection.setLocalDescription(offer)
      offerMadeRef.current = true
      setVoiceConnectionStatus('Offer sent; waiting for the other listener to answer...')
      socket.timeout(5000).emit('webrtc:offer', {
        roomCode,
        offer: connection.localDescription,
      }, (error, response = {}) => {
        if (error || !response.accepted) {
          const message = error
            ? 'The room server did not confirm that it relayed the voice offer.'
            : response.reason || 'The room server rejected the voice offer.'
          setVoiceError(message)
          setVoiceConnectionStatus('Could not relay the voice offer.')
        }
      })
    } catch (error) {
      offerMadeRef.current = false
      setVoiceError(error.message || 'Could not start voice connection')
    } finally {
      offerInProgressRef.current = false
    }
  }, [ensureConnection, roomCode])

  const stopPushToTalk = useCallback(() => {
    pressedRef.current = false
    pressSequenceRef.current += 1
    microphoneRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = false
    })
    if (transmittingRef.current && currentRequestRef.current) {
      socketRef.current?.emit('room:ptt-end', {
        roomCode,
        requestId: currentRequestRef.current,
      })
    }
    transmittingRef.current = false
    setIsTransmitting(false)
  }, [roomCode])

  const startPushToTalk = useCallback(async () => {
    if (
      pressedRef.current
      || pendingStartRef.current
      || !voiceReadyRef.current
      || (activeTalkerRef.current && activeTalkerRef.current !== userIdRef.current)
    ) return

    pressedRef.current = true
    pendingStartRef.current = true
    const pressSequence = ++pressSequenceRef.current
    setVoiceError('')

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not available in this browser')
      }
      if (!microphoneRef.current) {
        microphoneRef.current = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })
        microphoneRef.current.getAudioTracks().forEach((track) => {
          track.enabled = false
        })
      }
      if (!pressedRef.current || pressSequence !== pressSequenceRef.current) {
        pendingStartRef.current = false
        return
      }

      const       connection = ensureConnection()
      const audioTrack = microphoneRef.current.getAudioTracks()[0]
      if (!senderRef.current || !audioTrack || connection.connectionState !== 'connected') {
        throw new Error('Voice is still connecting. Try holding the mic again in a moment.')
      }
      await senderRef.current.replaceTrack(audioTrack)
      if (!pressedRef.current || pressSequence !== pressSequenceRef.current) {
        pendingStartRef.current = false
        return
      }

      const socket = socketRef.current
      if (!socket?.connected) throw new Error('Room connection is not ready')
      const requestId = `${socket.id}:${pressSequence}`
      currentRequestRef.current = requestId
      socket.emit('room:ptt-start', { roomCode }, (response = {}) => {
        pendingStartRef.current = false
        if (!pressedRef.current || pressSequence !== pressSequenceRef.current) {
          if (currentRequestRef.current === requestId) currentRequestRef.current = null
          if (response.granted) socket.emit('room:ptt-end', { roomCode, requestId })
          return
        }
        if (!response.granted) {
          pressedRef.current = false
          currentRequestRef.current = null
          setVoiceError(response.reason || 'Push-to-talk is unavailable')
          return
        }

        activeRequestRef.current = requestId
        audioTrack.enabled = true
        transmittingRef.current = true
        setIsTransmitting(true)
      })
    } catch (error) {
      pendingStartRef.current = false
      if (pressSequence === pressSequenceRef.current) {
        pressedRef.current = false
        currentRequestRef.current = null
        microphoneRef.current?.getAudioTracks().forEach((track) => {
          track.enabled = false
        })
        setVoiceError(error.message || 'Could not access the microphone')
      }
    }
  }, [ensureConnection, roomCode])

  const attachSocket = useCallback((socket) => {
    socketRef.current = socket
    const onRoomJoined = ({ iceServers, participants } = {}) => {
      iceServersRef.current = Array.isArray(iceServers) && iceServers.length
        ? iceServers
        : [{ urls: 'stun:stun.l.google.com:19302' }]
      iceServersReadyRef.current = true
      setVoiceError('')
      setVoiceConnectionStatus(
        Array.isArray(participants) && participants.length > 1
          ? 'Preparing the voice connection...'
          : 'Waiting for the second listener...',
      )
      const pendingOffer = pendingOfferRef.current
      pendingOfferRef.current = null
      if (pendingOffer) void handleOffer(pendingOffer)
    }
    const onUserJoined = ({ participants } = {}) => {
      if (Array.isArray(participants) && participants.length > 1) {
        setVoiceConnectionStatus('Waiting for the joining listener to start voice...')
      }
    }
    const onTalkerState = (payload) => handleTalkerState(payload)
    const onOffer = (payload) => { void handleOffer(payload) }
    const onAnswer = (payload) => { void handleAnswer(payload) }
    const onCandidate = (payload) => { void handleCandidate(payload) }
    const onDisconnect = () => {
      stopPushToTalk()
      pendingStartRef.current = false
      currentRequestRef.current = null
      activeRequestRef.current = null
      iceServersReadyRef.current = false
      setTalker(null)
      closeConnection()
      setVoiceConnectionStatus('Room connection lost.')
    }
    const onUserLeft = ({ participants } = {}) => {
      if (Array.isArray(participants) && participants.length < 2) {
        stopPushToTalk()
        pendingStartRef.current = false
        currentRequestRef.current = null
        activeRequestRef.current = null
        setTalker(null)
        closeConnection()
        setVoiceError('')
        setVoiceConnectionStatus('Waiting for the second listener...')
      }
    }

    socket.on('room:joined', onRoomJoined)
    socket.on('room:user-joined', onUserJoined)
    socket.on('room:ptt-state', onTalkerState)
    socket.on('webrtc:offer', onOffer)
    socket.on('webrtc:answer', onAnswer)
    socket.on('webrtc:ice-candidate', onCandidate)
    socket.on('disconnect', onDisconnect)
    socket.on('room:user-left', onUserLeft)

    return () => {
      stopPushToTalk()
      socket.off('room:joined', onRoomJoined)
      socket.off('room:user-joined', onUserJoined)
      socket.off('room:ptt-state', onTalkerState)
      socket.off('webrtc:offer', onOffer)
      socket.off('webrtc:answer', onAnswer)
      socket.off('webrtc:ice-candidate', onCandidate)
      socket.off('disconnect', onDisconnect)
      socket.off('room:user-left', onUserLeft)
      if (socketRef.current === socket) {
        socketRef.current = null
        closeConnection()
        microphoneRef.current?.getTracks().forEach((track) => track.stop())
        microphoneRef.current = null
        currentRequestRef.current = null
        activeRequestRef.current = null
        setTalker(null)
      }
    }
  }, [
    closeConnection,
    handleAnswer,
    handleCandidate,
    handleOffer,
    handleTalkerState,
    setTalker,
    stopPushToTalk,
  ])

  const enableVoicePlayback = useCallback(() => {
    remoteAudioRef.current?.play().then(() => {
      setNeedsEnableVoice(false)
      setVoiceError((current) => current === AUTOPLAY_ERROR ? '' : current)
    }).catch(() => {
      setNeedsEnableVoice(true)
      setVoiceError('Voice audio could not start. Check your browser audio settings.')
    })
  }, [])

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.volume = isPlaying ? 0.6 : 1
    }
  }, [isPlaying])

  return {
    activeTalker,
    attachSocket,
    enableVoicePlayback,
    isTransmitting,
    needsEnableVoice,
    remoteAudioRef,
    startPushToTalk,
    stopPushToTalk,
    voiceError,
    voiceConnectionStatus,
    voiceReady,
    initiateConnection,
  }
}
