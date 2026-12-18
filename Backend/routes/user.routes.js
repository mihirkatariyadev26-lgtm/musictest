import express from "express";
import {
  addYoutubeLink,
  createUser,
  getUser,
  loginUser,
  logoutUser,
  refreshAccess,
  removeYoutubeLink,
} from "../controllers/user.controller.js";

const router = express.Router();

router.post("/register", createUser);
router.post("/login", loginUser);
router.post("/refresh-token", refreshAccess);
router.post("/logout", logoutUser);
router.get("/:userId", getUser);
router.post("/:userId/youtube-link", addYoutubeLink);
router.delete("/:userId/youtube-link/:videoId", removeYoutubeLink);

export default router;
