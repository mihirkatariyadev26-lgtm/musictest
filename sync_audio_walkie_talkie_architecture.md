# Synchronized Audio Player & Walkie-Talkie Architecture Guide

## 1. Architectural Shift: Why We Avoid MP4-to-MP3 Conversion
* **Browser CORS & YouTube Restrictions:** Frontend JavaScript cannot directly fetch or download raw video streams from YouTube URLs due to CORS policies, dynamic stream signatures, and YouTube's Terms of Service.
* **Server Overhead:** Downloading and converting MP4s to MP3s on a backend adds unnecessary CPU load, storage costs, and latency.
* **Optimal Solution:** Combine the **YouTube IFrame Player API** (for zero-storage media streaming), **Socket.io** (for lightweight playback sync and signaling), and **WebRTC** (for peer-to-peer push-to-talk voice audio).

---

## 2. Core System Channels & Data Flow

| Channel | Path | Protocol / API | Payload & Purpose |
| :--- | :--- | :--- | :--- |
| **Media Stream** | YouTube CDN $\rightarrow$ User A & User B | YouTube IFrame Player API | Streams audio/video directly to each browser. Zero backend bandwidth used. |
| **Sync & Signaling** | User A $\leftrightarrow$ Node.js Server $\leftrightarrow$ User B | WebSockets (`Socket.io`) | Sends tiny ~100-byte JSON packets (`PLAY`, `PAUSE`, `SEEK`, `LOAD_VIDEO`, and WebRTC SDP/ICE handshakes). |
| **Walkie-Talkie Voice** | User A Mic $\leftrightarrow$ User B Speaker | WebRTC (`RTCPeerConnection`) | Direct Peer-to-Peer (P2P) encrypted Opus voice packets with sub-200ms latency. |

---

## 3. YouTube API Costs & Quotas
* **YouTube IFrame Player API (Playback & Sync):**
  * **100% Free** with unlimited plays, pauses, and seeks.
  * Requires **no API key** or Google Cloud billing account.
* **YouTube Data API v3 (Optional Search):**
  * Free daily quota of **10,000 units/day** (keyword search costs 100 units = 100 searches/day; metadata lookup costs 1 unit).
  * **Zero-Quota Tip:** Have users paste YouTube links directly and extract the `videoId` via Regex (`0` quota used). Fetch track titles and thumbnails for free using YouTube's oEmbed endpoint (`https://www.youtube.com/oembed?url=VIDEO_URL&format=json`).
* **Compliance & Audio-Only Note:**
  * YouTube does not offer an official audio-only stream. Its Terms of Service require the embedded player frame to remain visible at a minimum size of **200px × 200px** (which also prevents mobile browsers from pausing background playback).

---

## 4. Handling Ads & Asymmetric Sync ("Ready-Barrier" Handshake)
Because different browsers (e.g., Brave vs. Chrome) or sessions may receive different ad lengths (0s, 15s, or 20s), use a **Ready-Barrier** pattern so everyone starts the song together:

1. **Load Video:** Both clients call `player.loadVideoById(targetVideoId)`.
2. **Detect Ad Completion:** Inside `onStateChange`, monitor `player.getVideoData().video_id`. While an ad plays, YouTube uses a temporary ad ID. Once `video_id === targetVideoId` and state is `PLAYING`:
   * Client immediately pauses at `0:00` (`player.pauseVideo(); player.seekTo(0, true);`).
   * Client emits `USER_READY` to the server.
3. **Synchronized Drop:** Once all users in the room report `USER_READY` (or a **25-second safety timeout** expires), the server broadcasts `START_TOGETHER` so all clients call `player.playVideo()` simultaneously.
4. **Drift Correction & Late Joiners:**
   * The playback leader broadcasts a timestamp heartbeat every 2 seconds; clients correct drift over **1.25 seconds** with `player.seekTo(hostTime, true)`.
   * Mid-song joiners finish their ad, fetch the host's live timestamp, and seek straight into the active playback.

### Client-Side Ad-Barrier Reference Snippet
```javascript
let targetVideoId = '';
let hasReportedReady = false;

function onPlayerStateChange(event) {
  if (event.data === YT.PlayerState.PLAYING) {
    const currentPlayingId = player.getVideoData().video_id;

    // Ad has ended and actual song just started
    if (currentPlayingId === targetVideoId && !hasReportedReady) {
      hasReportedReady = true;
      player.pauseVideo();
      player.seekTo(0, true);
      socket.emit('USER_READY', { roomId, videoId: targetVideoId });
    }
  }
}

socket.on('START_TOGETHER', () => {
  player.playVideo();
});
```

---

## 5. Push-to-Talk (PTT) Walkie-Talkie & Audio Ducking
1. **Peer setup:** The host creates the WebRTC offer after the second listener joins. The guest answers using the offer's audio transceiver, so both clients send through the same negotiated channel. ICE candidates received before the remote description are buffered.
2. **Mic initialization:** On the first press, capture the microphone with echo cancellation, noise suppression, and automatic gain control. Keep its track disabled until speaking; enable the button only after the peer connection is ready.
3. **Press and hold:** Request the room's single-speaker lock with a unique press ID. Enable the microphone track only after the server grants the lock. The ID prevents a delayed release from ending a newer press.
4. **Release:** Disable the microphone track and end that specific lock. While a listener is speaking, duck YouTube to `40%` and play received voice at `60%`; when music is paused, received voice is played at `100%`.

The room also supports live, non-persisted chat and synchronized `Queue`, `Shuffle`, and `Repeat` playback orders. WebRTC uses a public STUN server; networks that require TURN relaying may need deployment-specific TURN configuration.

For networks that block direct peer connections, configure a managed Metered relay with `METERED_TURN_APP_NAME` and `METERED_TURN_API_KEY` on the backend. The backend fetches ICE credentials from Metered and sends only the resulting ICE server list to authenticated room members; the API key remains server-side. Alternatively, configure a publicly reachable coturn-compatible relay using `TURN_URLS` (comma-separated `turn:`/`turns:` URLs) and `TURN_SHARED_SECRET`; the backend signs short-lived per-user credentials, with `TURN_CREDENTIAL_TTL_SECONDS` defaulting to 3600. Never put provider keys or the shared secret in frontend environment variables.
