# AGENTS.md

## Scope
- This directory is the `Backend` package for the Music App workspace (per `package.json` name/author). It is not a git repository.
- ESM Node backend (`"type": "module"`). Entry point is `index.js`.
- Visual block diagram of the current backend: `backend-architecture.html` (open in a browser).

## Verified commands / config (from `package.json`)
- Install deps: `npm install` (uses `package-lock.json`).
- Run: `npm start` (`node index.js`). Dev/watch: `npm run dev` (`node --watch index.js`).
- Test script: `npm test` is a placeholder that exits with error by design.
- No build/lint/typecheck scripts are defined.

## Runtime / structure notes
- `index.js` loads env via `dotenv`, connects MongoDB via `mongoose`, serves JSON + CORS, mounts routes under `/api/users` and `/api/rooms`, and attaches Socket.IO to the same HTTP server.
- Default local DB URI: `mongodb://127.0.0.1:27017/music-app` (override with `MONGODB_URI`; see `.env.example`). `CLIENT_URL` defaults to `http://localhost:5173`.
- Code layout: `routes/` (Express routers) -> `controllers/` (handlers) -> `models/` (Mongoose models); `socket/` contains Socket.IO setup + in-memory presence map.
- Models: `User.playlist` stores YouTube video IDs only (no URL array). `Room` persists room history: `roomCode`, `name`, `host`, `guest`, `mode` (`music|voice`), `playSource` (`host|guest|mix`), `playbackOrder` (`queue|shuffle|repeat`), `mixPlaylist` (temp shuffled snapshot of both users' video IDs), `currentVideoId`, `status` (`active|ended`), and timestamps. It does not keep a track-by-track listening log.
- REST API: `POST /api/users/register` (creates user + issues refresh JWT, 15d TTL); `POST /api/users/login`; `POST /api/users/refresh-token`; `POST /api/users/logout`; `GET /api/users/:userId` and `DELETE /api/users/:userId/youtube-link/:videoId` were added for the frontend; `POST /api/users/:userId/youtube-link` (adds extracted YouTube ID to `playlist`); `POST /api/rooms` (requires `hostUserId`, accepts optional `name` and `playSource`; creates room in DB with unique code + share URL `/room/:roomCode`); `GET /api/rooms/history?userId=...` (lists rooms created or joined by the user); `GET /api/rooms/:roomCode` (DB lookup, populates host/guest playlists). Auth responses include a normalized `user.name` derived from email.
- Socket.IO: refresh-token auth (`handshake.auth.refreshToken` or Bearer header). Events include `room:join`, `room:play-source`, `room:playback-order` (`queue|shuffle|repeat`), `room:ptt-start|end` (simultaneous speakers allowed; active talk state is in-memory), `chat:send` (live room-only messages), `music:next`, `music:user-ready` / `music:start-together` (ad-ready start barrier with a 25-second fallback), `music:play|pause|seek|state`, and `webrtc:offer|answer|ice-candidate` (P2P signaling relay). Chat is not persisted.
- `music:next` uses `playbackOrder`: queue advances sequentially, shuffle selects a different track randomly when possible, and repeat replays the current track when it ends. `mixPlaylist` in DB is a shuffled snapshot for history/debug, not a consumed queue.
- Auth note: refresh-token JWT only (no access token flow implemented); refresh rotation uses an atomic token match/update. Secret: `JWT_REFRESH_SECRET`.

## Guidance for agents
- Preserve `package-lock.json` when changing dependencies; update via npm.
- Keep new backend behavior wired from `index.js` and placed in `routes/`, `controllers/`, `models/` (or `socket/` for realtime).
- There is no access-token/auth-middleware protection on REST routes yet; don't assume protected routes exist. Socket connections are refresh-token authenticated.
- Room creation currently trusts `hostUserId` in the request body (no REST auth); treat as temporary until REST auth middleware exists.