import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { createHmac } from "node:crypto";
import User from "../models/User.js";
import Room from "../models/Room.js";
import {
  addParticipant,
  getRoom,
  getRoomParticipants,
  removeParticipant,
  removeParticipantBySocket,
} from "./roomStore.js";

const getRefreshTokenSecret = () => {
  return process.env.JWT_REFRESH_SECRET || "dev-refresh-secret-change-me";
};

const defaultIceServers = [{ urls: "stun:stun.l.google.com:19302" }];

const getMeteredErrorMessage = (error) => {
  const message = typeof error?.message === "string" ? error.message : "";
  const status = message.match(/^Metered returned HTTP (\d{3})$/)?.[1];
  if (status === "401" || status === "403") {
    return "Metered rejected the API key. Check METERED_TURN_API_KEY in the backend environment.";
  }
  if (status === "404") {
    return "Metered app not found. Check METERED_TURN_APP_NAME in the backend environment.";
  }
  if (status === "429") {
    return "Metered rate limit reached. Check the provider dashboard and try again later.";
  }
  if (status) return `Metered credentials request failed (HTTP ${status}).`;
  if (error?.name === "AbortError") return "Metered credentials request timed out.";
  if (message === "Set a valid Metered app name and API key") {
    return "Set a valid Metered app name and API key in the backend environment.";
  }
  if (message === "Metered response did not contain a TURN server") {
    return "Metered returned no TURN server. Check the app and relay settings.";
  }
  return "Could not reach Metered or parse its credentials. Check backend logs and provider settings.";
};

const getMeteredIceServers = async () => {
  const appName = (process.env.METERED_TURN_APP_NAME || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\.metered\.live\/?$/i, "");
  const apiKey = process.env.METERED_TURN_API_KEY?.trim();
  if (!appName && !apiKey) return null;
  if (!appName || !apiKey || !/^[a-z0-9-]+$/i.test(appName)) {
    throw new Error("Set a valid Metered app name and API key");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL(
      `/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`,
      `https://${appName}.metered.live`,
    );
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`Metered returned HTTP ${response.status}`);

    const servers = await response.json();
    const validServers = Array.isArray(servers) && servers.length > 0
      && servers.every((server) => {
        const urls = Array.isArray(server?.urls) ? server.urls : [server?.urls];
        return urls.length > 0 && urls.every((serverUrl) => typeof serverUrl === "string");
      });
    const hasTurnServer = validServers && servers.some((server) => {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      return urls.some((serverUrl) => /^turns?:/i.test(serverUrl));
    });
    if (!hasTurnServer) throw new Error("Metered response did not contain a TURN server");

    return [...defaultIceServers, ...servers];
  } finally {
    clearTimeout(timeout);
  }
};

const getIceServers = async (userId) => {
  const meteredAppName = process.env.METERED_TURN_APP_NAME?.trim();
  const meteredApiKey = process.env.METERED_TURN_API_KEY?.trim();
  if (meteredAppName || meteredApiKey) {
    try {
      return { iceServers: await getMeteredIceServers(), error: null };
    } catch (error) {
      const message = typeof error?.message === "string"
        ? error.message.replace(/apiKey=[^\s&]*/gi, "apiKey=[REDACTED]").slice(0, 200)
        : error?.name || "Unknown error";
      console.error("Failed to load Metered TURN credentials:", message);
      return {
        iceServers: defaultIceServers,
        error: getMeteredErrorMessage(error),
      };
    }
  }

  const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
  const urls = (process.env.TURN_URLS || "").split(",").map((url) => url.trim()).filter(Boolean);
  const sharedSecret = process.env.TURN_SHARED_SECRET;
  if (!urls.length && !sharedSecret) return { iceServers, error: null };
  if (!urls.length || !sharedSecret) {
    return {
      iceServers,
      error: "Coturn requires both TURN_URLS and TURN_SHARED_SECRET.",
    };
  }

  const configuredTtl = Number(process.env.TURN_CREDENTIAL_TTL_SECONDS);
  const ttlSeconds = Number.isSafeInteger(configuredTtl) && configuredTtl >= 60 && configuredTtl <= 86400
    ? configuredTtl
    : 3600;
  const username = `${Math.floor(Date.now() / 1000) + ttlSeconds}:${userId}`;
  const credential = createHmac("sha1", sharedSecret).update(username).digest("base64");
  iceServers.push({ urls, username, credential });
  return { iceServers, error: null };
};

const extractToken = (socket) => {
  const authToken = socket.handshake.auth?.refreshToken;
  if (authToken) return authToken;

  const header = socket.handshake.headers?.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7);
  }
  return null;
};

const buildMixPlaylist = (hostPlaylist = [], guestPlaylist = [], extraIds = []) => {
  const combined = [...hostPlaylist, ...guestPlaylist, ...extraIds].filter(Boolean);
  // shuffle (Fisher-Yates) so mix is random order
  for (let i = combined.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }
  return combined;
};

const pickRandom = (arr = []) => {
  if (!arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
};

// host/guest playlists advance in order; mix picks randomly on each next/ended.
const pickNextVideoId = (source = [], playbackOrder, currentVideoId, reason) => {
  if (!source.length) return null;
  if (playbackOrder === "repeat" && reason === "ended" && currentVideoId) {
    return currentVideoId;
  }
  if (playbackOrder === "shuffle") {
    const choices = source.filter((videoId) => videoId !== currentVideoId);
    return pickRandom(choices.length ? choices : source);
  }
  const currentIndex = currentVideoId ? source.indexOf(currentVideoId) : -1;
  return source[(currentIndex + 1) % source.length];
};

const combinePlaylists = (roomDoc, hostUser, guestUser) => {
  const ids = [
    ...(hostUser?.playlist || []),
    ...(guestUser?.playlist || []),
    ...(roomDoc.sharedPlaylistAdditions || []),
  ].filter(Boolean);
  const removed = new Set(roomDoc.sharedPlaylistRemoved || []);
  return [...new Set(ids)].filter((id) => !removed.has(id));
};

// Every client sees the same shared queue, so every next/ended pick uses it too.
const getSourcePlaylist = (roomDoc, hostUser, guestUser) => (
  combinePlaylists(roomDoc, hostUser, guestUser)
);

const loadRoomUsers = async (roomDoc) => {
  const [hostUser, guestUser] = await Promise.all([
    User.findById(roomDoc.host).select("playlist email"),
    roomDoc.guest ? User.findById(roomDoc.guest).select("playlist email") : Promise.resolve(null),
  ]);
  return { hostUser, guestUser };
};

const getRoomSnapshot = (roomDoc, { hostUser, guestUser } = {}) => ({
  roomCode: roomDoc.roomCode,
  host: roomDoc.host?._id?.toString?.() || roomDoc.host?.toString?.() || roomDoc.host,
  guest: roomDoc.guest?._id?.toString?.() || roomDoc.guest?.toString?.() || roomDoc.guest || null,
  mode: roomDoc.mode,
  playSource: roomDoc.playSource,
  playbackOrder: roomDoc.playbackOrder || "queue",
  mixPlaylist: roomDoc.mixPlaylist || [],
  roomPlaylist: combinePlaylists(roomDoc, hostUser, guestUser),
  currentVideoId: roomDoc.currentVideoId || null,
  status: roomDoc.status,
});

export const initSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "*",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });
  const activeTalkers = new Map();
  const pendingStarts = new Map();
  const startTogether = (code, videoId) => {
    const pending = pendingStarts.get(code);
    if (!pending || pending.videoId !== videoId) return;
    clearTimeout(pending.timer);
    pendingStarts.delete(code);
    io.to(code).emit("music:start-together", {
      roomCode: code,
      videoId,
      serverTime: Date.now(),
    });
  };

  // Auth: require a valid refresh token (matches stored token) before socket connection.
  io.use(async (socket, next) => {
    try {
      const token = extractToken(socket);
      if (!token) return next(new Error("Authentication required"));

      const payload = jwt.verify(token, getRefreshTokenSecret());
      const user = await User.findById(payload.userId).select("_id email refreshToken");
      if (!user || user.refreshToken !== token) {
        return next(new Error("Invalid or expired refresh token"));
      }

      socket.data.user = { id: user._id.toString(), email: user.email };
      return next();
    } catch (error) {
      return next(new Error("Authentication failed"));
    }
  });

  io.on("connection", (socket) => {
    socket.emit("socket:ready", { user: socket.data.user });

    const emitRoomPlaylist = async (code, actorId = null) => {
      const roomDoc = await Room.findOne({ roomCode: code });
      if (!roomDoc) return null;
      const { hostUser, guestUser } = await loadRoomUsers(roomDoc);
      const playlist = combinePlaylists(roomDoc, hostUser, guestUser);
      roomDoc.mixPlaylist = buildMixPlaylist(hostUser?.playlist, guestUser?.playlist, playlist);
      await roomDoc.save();
      const payload = {
        roomCode: code,
        playlist,
        room: getRoomSnapshot(roomDoc, { hostUser, guestUser }),
        by: actorId,
      };
      io.to(code).emit("room:playlist", payload);
      return payload;
    };

    socket.on("room:join", async ({ roomCode }) => {
      try {
        if (!roomCode || typeof roomCode !== "string") {
          socket.emit("room:error", { message: "roomCode is required" });
          return;
        }

        const normalizedCode = roomCode.trim();
        const roomDoc = await Room.findOne({ roomCode: normalizedCode });
        if (!roomDoc) {
          socket.emit("room:error", { message: "Room not found" });
          return;
        }
        if (roomDoc.status !== "active") {
          socket.emit("room:error", { message: "Room is not active" });
          return;
        }

        const userId = socket.data.user.id;
        const isHost = roomDoc.host.toString() === userId;
        const isGuest = roomDoc.guest && roomDoc.guest.toString() === userId;

        if (!isHost && !isGuest) {
          if (roomDoc.guest) {
            socket.emit("room:full", { roomCode: normalizedCode });
            return;
          }
          roomDoc.guest = userId;
        }

        // Build/refresh mix playlist when both users are known.
        const { hostUser, guestUser } = await loadRoomUsers(roomDoc);
        const roomPlaylist = combinePlaylists(roomDoc, hostUser, guestUser);
        roomDoc.mixPlaylist = buildMixPlaylist(hostUser?.playlist, guestUser?.playlist, roomPlaylist);
        await roomDoc.save();

        addParticipant(normalizedCode, {
          socketId: socket.id,
          userId,
          email: socket.data.user.email,
        });

        socket.join(normalizedCode);
        socket.data.roomCode = normalizedCode;

        // Broadcast the canonical combined playlist to everyone already in the room.
        // This is what updates the host when the guest joins, and vice versa.
        await emitRoomPlaylist(normalizedCode, userId);

        const participants = getRoomParticipants(normalizedCode);
        const snapshot = getRoomSnapshot(roomDoc, { hostUser, guestUser });
        const iceServerConfig = await getIceServers(userId);
        const payload = {
          roomCode: normalizedCode,
          room: snapshot,
          participants,
          iceServers: iceServerConfig.iceServers,
          iceServerError: iceServerConfig.error,
        };

        socket.emit("room:joined", payload);
        socket.to(normalizedCode).emit("room:user-joined", {
          roomCode: normalizedCode,
          user: socket.data.user,
          participants,
          room: snapshot,
        });
      } catch (error) {
        socket.emit("room:error", { message: "Failed to join room", error: error.message });
      }
    });

    // Mode toggle: "music" = play song, "voice" = transmit voice.
    socket.on("playlist:add", async ({ roomCode, videoId } = {}) => {
      try {
        const code = roomCode || socket.data.roomCode;
        const id = typeof videoId === "string" ? videoId.trim() : "";
        if (!code || !id) return;
        const roomDoc = await Room.findOne({ roomCode: code });
        if (!roomDoc) return;
        const isMember = roomDoc.host.toString() === socket.data.user.id
          || (roomDoc.guest && roomDoc.guest.toString() === socket.data.user.id);
        if (!isMember || roomDoc.status !== "active") return;
        roomDoc.sharedPlaylistAdditions = [...new Set([...(roomDoc.sharedPlaylistAdditions || []), id])];
        roomDoc.sharedPlaylistRemoved = (roomDoc.sharedPlaylistRemoved || []).filter((value) => value !== id);
        await roomDoc.save();
        await emitRoomPlaylist(code, socket.data.user.id);
      } catch (error) {
        socket.emit("room:error", { message: "Failed to add track to room playlist", error: error.message });
      }
    });

    socket.on("playlist:remove", async ({ roomCode, videoId } = {}) => {
      try {
        const code = roomCode || socket.data.roomCode;
        const id = typeof videoId === "string" ? videoId.trim() : "";
        if (!code || !id) return;
        const roomDoc = await Room.findOne({ roomCode: code });
        if (!roomDoc) return;
        const isMember = roomDoc.host.toString() === socket.data.user.id
          || (roomDoc.guest && roomDoc.guest.toString() === socket.data.user.id);
        if (!isMember || roomDoc.status !== "active") return;
        roomDoc.sharedPlaylistAdditions = (roomDoc.sharedPlaylistAdditions || []).filter((value) => value !== id);
        roomDoc.sharedPlaylistRemoved = [...new Set([...(roomDoc.sharedPlaylistRemoved || []), id])];
        await roomDoc.save();
        await emitRoomPlaylist(code, socket.data.user.id);
      } catch (error) {
        socket.emit("room:error", { message: "Failed to remove track from room playlist", error: error.message });
      }
    });

    socket.on("playlist:refresh", async ({ roomCode } = {}) => {
      try {
        const code = roomCode || socket.data.roomCode;
        if (!code) return;
        await emitRoomPlaylist(code, socket.data.user.id);
      } catch (error) {
        socket.emit("room:error", { message: "Failed to refresh room playlist", error: error.message });
      }
    });

    socket.on("room:mode", async ({ roomCode, mode }) => {
      try {
        const code = roomCode || socket.data.roomCode;
        if (!code || !["music", "voice"].includes(mode)) {
          socket.emit("room:error", { message: "Valid roomCode and mode ('music'|'voice') are required" });
          return;
        }

        const roomDoc = await Room.findOne({ roomCode: code });
        if (!roomDoc) {
          socket.emit("room:error", { message: "Room not found" });
          return;
        }
        const userId = socket.data.user.id;
        const isMember = roomDoc.host.toString() === userId || (roomDoc.guest && roomDoc.guest.toString() === userId);
        if (!isMember) {
          socket.emit("room:error", { message: "Join the room first" });
          return;
        }

        roomDoc.mode = mode;
        await roomDoc.save();
        const { hostUser, guestUser } = await loadRoomUsers(roomDoc);
        io.to(code).emit("room:mode-changed", { roomCode: code, mode, by: userId, room: getRoomSnapshot(roomDoc, { hostUser, guestUser }) });
      } catch (error) {
        socket.emit("room:error", { message: "Failed to update mode", error: error.message });
      }
    });

    // playSource: "host" | "guest" | "mix"
    socket.on("room:play-source", async ({ roomCode, playSource }) => {
      try {
        const code = roomCode || socket.data.roomCode;
        if (!code || !["host", "guest", "mix"].includes(playSource)) {
          socket.emit("room:error", { message: "Valid playSource ('host'|'guest'|'mix') is required" });
          return;
        }

        const roomDoc = await Room.findOne({ roomCode: code });
        if (!roomDoc) {
          socket.emit("room:error", { message: "Room not found" });
          return;
        }
        const userId = socket.data.user.id;
        const isMember = roomDoc.host.toString() === userId || (roomDoc.guest && roomDoc.guest.toString() === userId);
        if (!isMember) {
          socket.emit("room:error", { message: "Join the room first" });
          return;
        }

        roomDoc.playSource = playSource;
        const { hostUser, guestUser } = await loadRoomUsers(roomDoc);
        const roomPlaylist = combinePlaylists(roomDoc, hostUser, guestUser);
        if (playSource === "mix" && roomDoc.guest) {
          roomDoc.mixPlaylist = buildMixPlaylist(hostUser?.playlist, guestUser?.playlist, roomPlaylist);
        }
        await roomDoc.save();

        io.to(code).emit("room:play-source-changed", {
          roomCode: code,
          playSource,
          by: userId,
          room: getRoomSnapshot(roomDoc, { hostUser, guestUser }),
        });
      } catch (error) {
        socket.emit("room:error", { message: "Failed to update play source", error: error.message });
      }
    });

    socket.on("room:playback-order", async ({ roomCode, playbackOrder } = {}) => {
      try {
        const code = roomCode || socket.data.roomCode;
        if (!code || !["queue", "shuffle", "repeat"].includes(playbackOrder)) {
          socket.emit("room:error", { message: "Valid playback order ('queue'|'shuffle'|'repeat') is required" });
          return;
        }

        const roomDoc = await Room.findOne({ roomCode: code });
        if (!roomDoc) {
          socket.emit("room:error", { message: "Room not found" });
          return;
        }
        const userId = socket.data.user.id;
        const isMember = roomDoc.host.toString() === userId || (roomDoc.guest && roomDoc.guest.toString() === userId);
        if (!isMember || socket.data.roomCode !== code) {
          socket.emit("room:error", { message: "Join the room first" });
          return;
        }

        roomDoc.playbackOrder = playbackOrder;
        await roomDoc.save();
        const { hostUser, guestUser } = await loadRoomUsers(roomDoc);
        io.to(code).emit("room:playback-order-changed", {
          roomCode: code,
          playbackOrder,
          by: userId,
          room: getRoomSnapshot(roomDoc, { hostUser, guestUser }),
        });
      } catch (error) {
        socket.emit("room:error", { message: "Failed to update playback order", error: error.message });
      }
    });

    // Apply the shared playback order; a client may request an explicit videoId for a manual pick.
    socket.on("music:next", async ({ roomCode, reason, videoId, autoPlay } = {}) => {
      try {
        const code = roomCode || socket.data.roomCode;
        if (!code) {
          socket.emit("room:error", { message: "roomCode is required" });
          return;
        }

        const roomDoc = await Room.findOne({ roomCode: code });
        if (!roomDoc) {
          socket.emit("room:error", { message: "Room not found" });
          return;
        }
        const userId = socket.data.user.id;
        const isMember = roomDoc.host.toString() === userId || (roomDoc.guest && roomDoc.guest.toString() === userId);
        if (!isMember) {
          socket.emit("room:error", { message: "Join the room first" });
          return;
        }

        const { hostUser, guestUser } = await loadRoomUsers(roomDoc);
        const roomPlaylist = combinePlaylists(roomDoc, hostUser, guestUser);

        let nextVideoId = null;
        if (typeof videoId === "string" && videoId.trim() && roomPlaylist.includes(videoId.trim())) {
          nextVideoId = videoId.trim();
        }

        if (!nextVideoId) {
          const source = getSourcePlaylist(roomDoc, hostUser, guestUser);
          nextVideoId = pickNextVideoId(
            source,
            roomDoc.playbackOrder || "queue",
            roomDoc.currentVideoId,
            reason,
          );
        }

        if (!nextVideoId) {
          socket.emit("room:error", { message: "No tracks available for selected play source" });
          return;
        }

        roomDoc.currentVideoId = nextVideoId;
        // Keep mixPlaylist as a shuffled snapshot for history/debug; playback uses the shared room playlist.
        roomDoc.mixPlaylist = buildMixPlaylist(hostUser?.playlist, guestUser?.playlist, roomPlaylist);
        await roomDoc.save();

        const shouldAutoPlay = typeof autoPlay === "boolean" ? autoPlay : false;
        const priorStart = pendingStarts.get(code);
        if (priorStart) clearTimeout(priorStart.timer);
        pendingStarts.delete(code);
        if (shouldAutoPlay) {
          const timer = setTimeout(() => startTogether(code, nextVideoId), 25000);
          pendingStarts.set(code, {
            videoId: nextVideoId,
            ready: new Set(),
            timer,
          });
        }

        io.to(code).emit("music:track-selected", {
          roomCode: code,
          videoId: nextVideoId,
          currentTime: 0,
          playSource: roomDoc.playSource,
          reason: reason || "next", // "next" | "ended" | "manual"
          autoPlay: shouldAutoPlay,
          by: userId,
          serverTime: Date.now(),
          room: getRoomSnapshot(roomDoc, { hostUser, guestUser }),
        });
      } catch (error) {
        socket.emit("room:error", { message: "Failed to select next track", error: error.message });
      }
    });

    // Music sync events (server relays timestamps/state; clients keep in sync).
    socket.on("music:play", (payload = {}) => {
      const code = payload.roomCode || socket.data.roomCode;
      if (!code) return;
      socket.to(code).emit("music:play", { ...payload, roomCode: code, from: socket.data.user.id, serverTime: Date.now() });
    });

    socket.on("music:pause", (payload = {}) => {
      const code = payload.roomCode || socket.data.roomCode;
      if (!code) return;
      socket.to(code).emit("music:pause", { ...payload, roomCode: code, from: socket.data.user.id, serverTime: Date.now() });
    });

    socket.on("music:seek", (payload = {}) => {
      const code = payload.roomCode || socket.data.roomCode;
      if (!code) return;
      socket.to(code).emit("music:seek", { ...payload, roomCode: code, from: socket.data.user.id, serverTime: Date.now() });
    });

    socket.on("music:state", (payload = {}) => {
      // For periodic sync/late joiners (currentTime, isPlaying, trackId/videoId, etc.)
      const code = payload.roomCode || socket.data.roomCode;
      if (!code) return;
      socket.to(code).emit("music:state", { ...payload, roomCode: code, from: socket.data.user.id, serverTime: Date.now() });
    });

    socket.on("music:sync-request", (payload = {}) => {
      // A late joiner asks the room for the current playback state.
      const code = payload.roomCode || socket.data.roomCode;
      if (!code) return;
      socket.to(code).emit("music:sync-request", {
        roomCode: code,
        from: socket.data.user.id,
        serverTime: Date.now(),
      });
    });

    socket.on("music:user-ready", ({ roomCode, videoId } = {}) => {
      const code = roomCode || socket.data.roomCode;
      const pending = pendingStarts.get(code);
      if (!pending || pending.videoId !== videoId || socket.data.roomCode !== code || !socket.rooms.has(code)) return;
      pending.ready.add(socket.data.user.id);
      const participantIds = getRoomParticipants(code).map((participant) => participant.userId);
      if (participantIds.length && participantIds.every((userId) => pending.ready.has(userId))) {
        startTogether(code, videoId);
      }
    });

    socket.on("chat:send", (payload = {}) => {
      const code = payload.roomCode || socket.data.roomCode;
      const text = typeof payload.text === "string" ? payload.text.trim().slice(0, 1000) : "";
      if (!code || socket.data.roomCode !== code || !socket.rooms.has(code) || !text) return;
      io.to(code).emit("chat:message", {
        roomCode: code,
        userId: socket.data.user.id,
        name: socket.data.user.email?.split("@")[0] || "Listener",
        text,
        sentAt: Date.now(),
      });
    });

    socket.on("room:ptt-start", (payload = {}, acknowledge = () => {}) => {
      const code = payload.roomCode || socket.data.roomCode;
      if (!code || socket.data.roomCode !== code || !socket.rooms.has(code)) {
        acknowledge({ granted: false, reason: "Join the room first" });
        return;
      }
      const requestId = typeof payload.requestId === "string" && payload.requestId.length <= 128
        ? payload.requestId
        : socket.id;
      const currentTalker = activeTalkers.get(code);
      if (currentTalker && currentTalker.socketId !== socket.id) {
        acknowledge({ granted: false, reason: "Someone else is speaking" });
        return;
      }
      if (currentTalker && currentTalker.requestId !== requestId) {
        io.to(code).emit("room:ptt-state", {
          roomCode: code,
          userId: currentTalker.userId,
          requestId: currentTalker.requestId,
          active: false,
        });
      }
      activeTalkers.set(code, { userId: socket.data.user.id, socketId: socket.id, requestId });
      acknowledge({ granted: true });
      io.to(code).emit("room:ptt-state", {
        roomCode: code,
        userId: socket.data.user.id,
        requestId,
        active: true,
      });
    });

    const stopTalking = (code, requestId = null) => {
      const currentTalker = activeTalkers.get(code);
      if (!currentTalker || currentTalker.socketId !== socket.id) return;
      if (requestId && currentTalker.requestId !== requestId) return;
      activeTalkers.delete(code);
      io.to(code).emit("room:ptt-state", {
        roomCode: code,
        userId: currentTalker.userId,
        requestId: currentTalker.requestId,
        active: false,
      });
    };

    socket.on("room:ptt-end", ({ roomCode, requestId } = {}) => {
      const code = roomCode || socket.data.roomCode;
      if (code) stopTalking(code, requestId);
    });

    // WebRTC signaling for P2P (voice/media). Server only relays.
    socket.on("webrtc:offer", ({ roomCode, offer } = {}) => {
      const code = roomCode || socket.data.roomCode;
      if (!code || code !== socket.data.roomCode || !socket.rooms.has(code) || !offer) return;
      socket.to(code).emit("webrtc:offer", { roomCode: code, offer, from: socket.data.user.id });
    });

    socket.on("webrtc:answer", ({ roomCode, answer } = {}) => {
      const code = roomCode || socket.data.roomCode;
      if (!code || code !== socket.data.roomCode || !socket.rooms.has(code) || !answer) return;
      socket.to(code).emit("webrtc:answer", { roomCode: code, answer, from: socket.data.user.id });
    });

    socket.on("webrtc:ice-candidate", ({ roomCode, candidate } = {}) => {
      const code = roomCode || socket.data.roomCode;
      if (!code || code !== socket.data.roomCode || !socket.rooms.has(code) || !candidate) return;
      socket.to(code).emit("webrtc:ice-candidate", { roomCode: code, candidate, from: socket.data.user.id });
    });

    socket.on("room:leave", ({ roomCode } = {}) => {
      const code = roomCode || socket.data.roomCode;
      if (!code) return;

      stopTalking(code);
      socket.leave(code);
      const removed = removeParticipant(code, socket.data.user.id);
      if (removed && !removed.empty) {
        io.to(code).emit("room:user-left", {
          roomCode: code,
          userId: socket.data.user.id,
          participants: getRoomParticipants(code),
        });
      }
      socket.data.roomCode = null;
    });

    socket.on("disconnect", () => {
      if (socket.data.roomCode) stopTalking(socket.data.roomCode);
      const removed = removeParticipantBySocket(socket.id);
      if (removed && !removed.empty) {
        io.to(removed.roomCode).emit("room:user-left", {
          roomCode: removed.roomCode,
          userId: removed.userId,
          participants: getRoomParticipants(removed.roomCode),
        });
      }
    });
  });

  return io;
};
