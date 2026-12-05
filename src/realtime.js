// Holds the Socket.IO server so services can push events without importing app.js.
// src/socket.js sets it when the server starts. In scripts and tests it is unset,
// and pushes are skipped: the data is still saved and shown on the next fetch.
//
// Every signed-in socket joins a room named after its user id (see src/socket.js),
// so pushing to a user means emitting to that room.
let io = null;

const setIO = (server) => { io = server; };

// Socket.IO accepts many rooms at once; batches keep each packet a sensible size.
const ROOM_BATCH = 500;

function emitToUsers(userIds, event, payload) {
    if (!io || !Array.isArray(userIds) || userIds.length === 0) return;
    for (let i = 0; i < userIds.length; i += ROOM_BATCH) {
        io.to(userIds.slice(i, i + ROOM_BATCH)).emit(event, payload);
    }
}

module.exports = { setIO, emitToUsers };
