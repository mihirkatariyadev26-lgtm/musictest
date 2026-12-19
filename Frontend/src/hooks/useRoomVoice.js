import { useCallback, useEffect, useRef, useState } from 'react'

const AUTOPLAY_ERROR = 'Tap Enable voice to hear your person.'

export default function useRoomVoice({ roomCode, userId, isPlaying }) {
  const [activeTalkers, setActiveTalkers] = useState([])
  const [isTransmitting, setIsTransmitting] = useState(false)
  const [voiceReady, setVoiceReady] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [voiceConnectionStatus, setVoiceConnectionStatus] = useState('Your person will be here soon. The mic is waiting.')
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
  const activeTalkersRef = useRef(new Map())
  const currentRequestRef = useRef(null)
  const pressSequenceRef = useRef(0)
  const isPlayingRef = useRef(isPlaying)
  const userIdRef = useRef(userId)
  const voiceReadyRef = useRef(voiceReady)

  isPlayingRef.current = isPlaying
  userIdRef.current = userId
  voiceReadyRef.current = voiceReady

  const clearTalkers = useCallback(() => {
    activeTalkersRef.current.clear()
    setActiveTalkers([])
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
        throw new Error('Voice is not available here.')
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
          setVoiceConnectionStatus("You're connected. Hold the mic to say hello.")
        } else if (connection.connectionState === 'failed') {
          setVoiceReady(false)
          setVoiceError("Your voices couldn't quite find each other. Try again in a moment.")
          setVoiceConnectionStatus('The conversation needs a moment.')
        } else if (connection.connectionState === 'disconnected') {
          setVoiceReady(false)
          setVoiceError('The conversation paused for a moment. Finding its way back...')
          setVoiceConnectionStatus('Bringing your voices together again...')
        } else if (connection.connectionState === 'connecting') {
          setVoiceConnectionStatus('Bringing your voices together...')
        }
      }
      connection.oniceconnectionstatechange = () => {
        if (connectionRef.current !== connection || voiceReadyRef.current) return
        if (connection.iceConnectionState === 'checking') {
          setVoiceConnectionStatus('Finding the clearest path for your voices...')
        } else if (connection.iceConnectionState === 'failed') {
          setVoiceConnectionStatus("Your voices couldn't quite find each other. Try again in a moment.")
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
      setVoiceConnectionStatus('One moment - getting the room ready for a conversation...')
      return
    }
    try {
      setVoiceConnectionStatus('Making room for your voice...')
      const connection = ensureConnection()
      await connection.setRemoteDescription(offer)
      const transceiver = connection.getTransceivers()
        .find((item) => item.mid !== null && item.receiver.track.kind === 'audio')
      if (!transceiver) throw new Error('Your voice could not join just yet.')
      transceiver.direction = 'sendrecv'
      senderRef.current = transceiver.sender
      await addPendingCandidates(connection)
      const answer = await connection.createAnswer()
      await connection.setLocalDescription(answer)
      setVoiceConnectionStatus('Almost there - bringing both voices together...')
      const socket = socketRef.current
      socket?.timeout(5000).emit('webrtc:answer', {
        roomCode,
        answer: connection.localDescription,
      }, (error, response = {}) => {
        if (error || !response.accepted) {
          setVoiceError('Your voice could not join just yet. Please try again.')
          setVoiceConnectionStatus('Taking a moment to find the conversation...')
        }
      })
    } catch {
      setVoiceError('Your voice could not join just yet. Please try again.')
    }
  }, [addPendingCandidates, ensureConnection, roomCode])

  const handleAnswer = useCallback(async ({ answer, from } = {}) => {
    if (!answer || from === userIdRef.current) return
    try {
      const connection = connectionRef.current
      if (!connection) throw new Error('Voice connection is not initialized')
      setVoiceConnectionStatus('Almost there - bringing both voices together...')
      await connection.setRemoteDescription(answer)
      await addPendingCandidates(connection)
    } catch {
      setVoiceError('Your voice could not join just yet. Please try again.')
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
    } catch {
      setVoiceError('Your voice lost its way for a moment. Please try again.')
    }
  }, [ensureConnection])

  const handleTalkerState = useCallback(({ userId: talkerId, active, requestId } = {}) => {
    if (!talkerId) return
    const talkerKey = requestId || talkerId
    if (active) {
      activeTalkersRef.current.set(talkerKey, { userId: talkerId, requestId })
    } else if (requestId) {
      activeTalkersRef.current.delete(talkerKey)
    } else {
      for (const [key, talker] of activeTalkersRef.current) {
        if (talker.userId === talkerId) activeTalkersRef.current.delete(key)
      }
    }
    setActiveTalkers(Array.from(activeTalkersRef.current.values()))

    if (
      !active
      && talkerId === userIdRef.current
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
  }, [])

  const initiateConnection = useCallback(async () => {
    const socket = socketRef.current
    if (!socket?.connected || offerMadeRef.current || offerInProgressRef.current) return

    let connection
    try {
      connection = ensureConnection(true)
      if (connection.signalingState !== 'stable') return
      offerInProgressRef.current = true
      setVoiceConnectionStatus('Getting your voices ready...')
      const offer = await connection.createOffer()
      await connection.setLocalDescription(offer)
      offerMadeRef.current = true
      setVoiceConnectionStatus('Waiting for your person to join the conversation...')
      socket.timeout(5000).emit('webrtc:offer', {
        roomCode,
        offer: connection.localDescription,
      }, (error, response = {}) => {
        if (error || !response.accepted) {
          setVoiceError('Your voice could not join just yet. Please try again.')
          setVoiceConnectionStatus('Taking a moment to find the conversation...')
        }
      })
    } catch {
      offerMadeRef.current = false
      setVoiceError('Your voice could not join just yet. Please try again.')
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
    if (pressedRef.current || pendingStartRef.current || !voiceReadyRef.current) return

    pressedRef.current = true
    pendingStartRef.current = true
    const pressSequence = ++pressSequenceRef.current
    setVoiceError('')

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Please allow microphone access to talk.')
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

      const connection = ensureConnection()
      const audioTrack = microphoneRef.current.getAudioTracks()[0]
      if (!senderRef.current || !audioTrack || connection.connectionState !== 'connected') {
        throw new Error('The mic is still waking up. Try holding it again in a moment.')
      }
      await senderRef.current.replaceTrack(audioTrack)
      if (!pressedRef.current || pressSequence !== pressSequenceRef.current) {
        pendingStartRef.current = false
        return
      }

      const socket = socketRef.current
      if (!socket?.connected) throw new Error('The room is finding its way back. Try again in a moment.')
      const requestId = `${socket.id}:${pressSequence}`
      currentRequestRef.current = requestId
      socket.emit('room:ptt-start', { roomCode, requestId }, (response = {}) => {
        pendingStartRef.current = false
        if (!pressedRef.current || pressSequence !== pressSequenceRef.current) {
          if (currentRequestRef.current === requestId) currentRequestRef.current = null
          if (response.granted) socket.emit('room:ptt-end', { roomCode, requestId })
          return
        }
        if (!response.granted) {
          pressedRef.current = false
          currentRequestRef.current = null
          setVoiceError('The mic is having a little pause. Try holding it again in a moment.')
          return
        }

        audioTrack.enabled = true
        transmittingRef.current = true
        setIsTransmitting(true)
      })
    } catch {
      pendingStartRef.current = false
      if (pressSequence === pressSequenceRef.current) {
        pressedRef.current = false
        currentRequestRef.current = null
        microphoneRef.current?.getAudioTracks().forEach((track) => {
          track.enabled = false
        })
        setVoiceError('Allow microphone access to talk, then try again.')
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
          ? 'Bringing both voices together...'
          : 'Your person will be here soon. The mic is waiting.',
      )
      const pendingOffer = pendingOfferRef.current
      pendingOfferRef.current = null
      if (pendingOffer) void handleOffer(pendingOffer)
    }
    const onUserJoined = ({ participants } = {}) => {
      if (Array.isArray(participants) && participants.length > 1) {
        setVoiceConnectionStatus('Your person is here. Getting the conversation ready...')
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
      iceServersReadyRef.current = false
      clearTalkers()
      closeConnection()
      setVoiceConnectionStatus("A little pause - we're finding your room again.")
    }
    const onUserLeft = ({ participants } = {}) => {
      if (Array.isArray(participants) && participants.length < 2) {
        stopPushToTalk()
        pendingStartRef.current = false
        currentRequestRef.current = null
        clearTalkers()
        closeConnection()
        setVoiceError('')
        setVoiceConnectionStatus('Your person will be here soon. The mic is waiting.')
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
        clearTalkers()
      }
    }
  }, [
    closeConnection,
    clearTalkers,
    handleAnswer,
    handleCandidate,
    handleOffer,
    handleTalkerState,
    stopPushToTalk,
  ])

  const enableVoicePlayback = useCallback(() => {
    remoteAudioRef.current?.play().then(() => {
      setNeedsEnableVoice(false)
      setVoiceError((current) => current === AUTOPLAY_ERROR ? '' : current)
    }).catch(() => {
      setNeedsEnableVoice(true)
      setVoiceError("We couldn't play their voice just yet. Check your sound and try again.")
    })
  }, [])

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.volume = isPlaying ? 0.6 : 1
    }
  }, [isPlaying])

  return {
    activeTalkers,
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
