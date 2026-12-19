import crypto from "crypto";
import mongoose from "mongoose";
import Room from "../models/Room.js";
import User from "../models/User.js";

const generateRoomCode = () => crypto.randomBytes(4).toString("hex"); // 8-char code

export const createRoom = async (req, res) => {
  try {
    const { hostUserId, playSource } = req.body;
    if (!hostUserId) {
      return res.status(400).json({ message: "hostUserId is required" });
    }
    const name = typeof req.body.name === "string" ? req.body.name.trim().slice(0, 60) : "";

    const host = await User.findById(hostUserId).select("_id");
    if (!host) {
      return res.status(404).json({ message: "Host user not found" });
    }

    let roomCode = generateRoomCode();
    while (await Room.exists({ roomCode })) {
      roomCode = generateRoomCode();
    }

    const room = await Room.create({
      roomCode,
      name: name || "Late night listening",
      host: host._id,
      playSource: ["host", "guest", "mix"].includes(playSource) ? playSource : "host",
    });

    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
    const shareUrl = `${clientUrl}/room/${roomCode}`;

    return res.status(201).json({
      message: "Room created",
      room: {
        roomCode: room.roomCode,
        name: room.name,
        host: room.host,
        guest: room.guest,
        mode: room.mode,
        playSource: room.playSource,
        mixPlaylist: room.mixPlaylist,
        currentVideoId: room.currentVideoId,
        status: room.status,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      },
      shareUrl,
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to create room", error: error.message });
  }
};

export const getRoomHistory = async (req, res) => {
  try {
    const { userId } = req.query;
    if (typeof userId !== "string" || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "A valid userId is required" });
    }

    const rooms = await Room.find({ $or: [{ host: userId }, { guest: userId }] })
      .select("roomCode name currentVideoId status createdAt updatedAt")
      .sort({ updatedAt: -1 })
      .lean();

    return res.status(200).json({ rooms });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch room history", error: error.message });
  }
};

export const getRoomByCode = async (req, res) => {
  try {
    const { roomCode } = req.params;
    const room = await Room.findOne({ roomCode })
      .populate("host", "email playlist")
      .populate("guest", "email playlist");

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    return res.status(200).json({ room });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch room", error: error.message });
  }
};
