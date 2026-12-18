// In-memory presence map for active socket connections (DB is source of truth for room history).
const rooms = new Map();

export const getRoom = (roomCode) => rooms.get(roomCode);

export const ensureRoom = (roomCode) => {
  if (!rooms.has(roomCode)) {
    rooms.set(roomCode, {
      code: roomCode,
      participants: new Map(), // userId -> { socketId, userId, email }
    });
  }
  return rooms.get(roomCode);
};

export const addParticipant = (roomCode, participant) => {
  const room = ensureRoom(roomCode);
  room.participants.set(participant.userId, participant);
  return room;
};

export const removeParticipant = (roomCode, userId) => {
  const room = rooms.get(roomCode);
  if (!room || !room.participants.has(userId)) return null;
  room.participants.delete(userId);
  const empty = room.participants.size === 0;
  if (empty) rooms.delete(roomCode);
  return { roomCode, userId, room, empty };
};

export const removeParticipantBySocket = (socketId) => {
  for (const [roomCode, room] of rooms.entries()) {
    for (const [userId, participant] of room.participants.entries()) {
      if (participant.socketId === socketId) {
        room.participants.delete(userId);
        const empty = room.participants.size === 0;
        if (empty) rooms.delete(roomCode);
        return { roomCode, userId, room, empty };
      }
    }
  }
  return null;
};

export const getRoomParticipants = (roomCode) => {
  const room = rooms.get(roomCode);
  if (!room) return [];
  return Array.from(room.participants.values()).map(({ userId, email }) => ({ userId, email }));
};
