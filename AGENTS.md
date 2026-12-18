# AGENTS.md

## Workspace layout
- Not a git repo and no root `package.json`/workspace runner. This is two separate npm projects: `Frontend/` and `Backend/` (each has its own `package-lock.json`; use `npm` there, not pnpm/yarn/bun).
- Read the package-specific guides before editing inside a package: `Frontend/AGENTS.md`, `Backend/AGENTS.md`. `Backend/backend-architecture.html` is a visual map of the current backend.

## Commands (run from the package directory)
- Frontend (`Frontend/`): `npm run dev` (Vite), `npm run build`, `npm run lint`, `npm run preview`. No test/typecheck scripts.
- Backend (`Backend/`): `npm run dev` (`node --watch index.js`), `npm start` (`node index.js`). `npm test` is a placeholder that intentionally exits with error. No build/lint/typecheck scripts.
- Install per package with `npm install`/`npm ci`; preserve the existing `package-lock.json`.

## Cross-package gotchas
- Frontend is wired to backend via `Frontend/src/api.js` and Socket.IO. Set API base with `Frontend/.env` (`VITE_API_URL`, see `.env.example`; defaults to `http://localhost:5000`). Backend session/refresh token is stored in `localStorage` key `synq_session`; Socket.IO auth uses that refresh token.
- Playlist is stored server-side as YouTube video IDs only. Frontend songs are synthesized from those IDs; no title/metadata API is used.
- Backend requires MongoDB and env config. Copy/check `Backend/.env.example`; `Backend/index.js` defaults: `MONGODB_URI=mongodb://127.0.0.1:27017/music-app`, `PORT=5000`, `CLIENT_URL=http://localhost:5173`, `JWT_REFRESH_SECRET` fallback is dev-only.
- Socket.IO membership is capped at 2 users in memory; RoomView's Host/Guest preview switch is only a local permission preview. `room:play-source` is server-authoritative; UI mode `guests` maps to backend `playSource: guest`, `host`/`mix` map directly.
- Room playlist is shared/combined: backend `Room` stores `sharedPlaylistAdditions` / `sharedPlaylistRemoved`; socket `playlist:add|remove|refresh` broadcasts `room:playlist`. RoomView shows one shared YouTube player, not separate host/guest players.
- Backend REST routes are mostly unprotected (room creation trusts `hostUserId`); Socket.IO connections require a valid refresh token. Do not assume REST auth middleware exists.
- `Frontend/README.md` is generic Vite boilerplate; trust package configs/code over it.
