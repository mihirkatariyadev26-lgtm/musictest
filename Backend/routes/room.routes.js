import express from "express";
import { createRoom, getRoomByCode, getRoomHistory } from "../controllers/room.controller.js";

const router = express.Router();

router.post("/", createRoom);
router.get("/history", getRoomHistory);
router.get("/:roomCode", getRoomByCode);

export default router;
