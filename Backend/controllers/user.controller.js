import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

const REFRESH_TOKEN_TTL = "15d";

const getRefreshTokenSecret = () => {
  return process.env.JWT_REFRESH_SECRET || "dev-refresh-secret-change-me";
};

const generateRefreshToken = (userId) => {
  return jwt.sign({ userId }, getRefreshTokenSecret(), {
    expiresIn: REFRESH_TOKEN_TTL,
  });
};

const extractYouTubeVideoId = (link) => {
  if (typeof link !== "string") return null;
  const trimmed = link.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  const patterns = [
    /[?&]v=([a-zA-Z0-9_-]{11})/, // youtube.com/watch?v=ID
    /youtu\.be\/([a-zA-Z0-9_-]{11})/, // youtu.be/ID
    /youtube\.com\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/, // embed/shorts/live
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match?.[1]) return match[1];
  }

  return null;
};

const toUserPayload = (user) => ({
  id: user._id,
  email: user.email,
  name: user.email.split("@")[0].replace(/[._-]/g, " "),
  playlist: user.playlist || [],
});

export const createUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(409).json({ message: "User already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      email,
      password: hashedPassword,
    });

    const refreshToken = generateRefreshToken(user._id.toString());
    user.refreshToken = refreshToken;
    await user.save();

    return res.status(201).json({
      message: "User created",
      refreshToken,
      user: toUserPayload(user),
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to create user", error: error.message });
  }
};

export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const refreshToken = generateRefreshToken(user._id.toString());
    user.refreshToken = refreshToken;
    await user.save();

    return res.status(200).json({
      message: "Login successful",
      refreshToken,
      user: toUserPayload(user),
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to login", error: error.message });
  }
};

export const refreshAccess = async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({ message: "Refresh token is required" });
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, getRefreshTokenSecret());
    } catch (error) {
      return res.status(401).json({ message: "Invalid or expired refresh token" });
    }

    const newRefreshToken = generateRefreshToken(payload.userId);
    const user = await User.findOneAndUpdate(
      { _id: payload.userId, refreshToken },
      { $set: { refreshToken: newRefreshToken } },
      { returnDocument: "after", runValidators: true }
    );
    if (!user) {
      return res.status(401).json({ message: "Invalid refresh token" });
    }

    return res.status(200).json({
      message: "Refresh token rotated",
      refreshToken: newRefreshToken,
      user: toUserPayload(user),
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to refresh token", error: error.message });
  }
};

export const logoutUser = async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({ message: "Refresh token is required" });
    }

    const user = await User.findOne({ refreshToken });
    if (user) {
      user.refreshToken = null;
      await user.save();
    }

    return res.status(200).json({ message: "Logged out" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to logout", error: error.message });
  }
};

export const addYoutubeLink = async (req, res) => {
  try {
    const { userId } = req.params;
    const { link } = req.body;

    if (!link) {
      return res.status(400).json({ message: "YouTube link is required" });
    }

    const videoId = extractYouTubeVideoId(link);
    if (!videoId) {
      return res.status(400).json({ message: "Invalid YouTube link" });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { $addToSet: { playlist: videoId } },
      { returnDocument: "after" }
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({
      message: "YouTube video added to playlist",
      videoId,
      user: toUserPayload(user),
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to add YouTube link", error: error.message });
  }
};

export const removeYoutubeLink = async (req, res) => {
  try {
    const { userId, videoId } = req.params;
    if (!videoId) {
      return res.status(400).json({ message: "videoId is required" });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { $pull: { playlist: videoId } },
      { returnDocument: "after" }
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({
      message: "YouTube video removed from playlist",
      videoId,
      user: toUserPayload(user),
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to remove YouTube link", error: error.message });
  }
};

export const getUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).select("email playlist");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    return res.status(200).json({ user: toUserPayload(user) });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch user", error: error.message });
  }
};
