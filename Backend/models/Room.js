import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    roomCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    name: {
      type: String,
      trim: true,
      maxlength: 60,
      default: "Late night listening",
    },
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    guest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    // "music" = song/audio playback mode, "voice" = mic/voice mode (UI toggle)
    mode: {
      type: String,
      enum: ["music", "voice"],
      default: "music",
    },
    // Which playlist is used for playback selection
    playSource: {
      type: String,
      enum: ["host", "guest", "mix"],
      default: "host",
    },
    playbackOrder: {
      type: String,
      enum: ["queue", "shuffle", "repeat"],
      default: "queue",
    },
    // Temporary mix of both users' playlists (video IDs), built when both users are in room
    mixPlaylist: {
      type: [String],
      default: [],
    },
    // Shared room queue edits that should appear for both listeners.
    sharedPlaylistAdditions: {
      type: [String],
      default: [],
    },
    sharedPlaylistRemoved: {
      type: [String],
      default: [],
    },
    currentVideoId: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ["active", "ended"],
      default: "active",
    },
  },
  { timestamps: true }
);

const Room = mongoose.model("Room", roomSchema);

export default Room;
