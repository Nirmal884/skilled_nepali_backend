// Socket.IO: live chat between a jobseeker and an employer, and live in-app notifications
// (the `notification:new` event, pushed through src/realtime.js).
// A socket signs in with the same `token` cookie as the REST API.
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { getAccessSecret } = require('./config/jwt');
const { isActiveUser } = require('./middleware/auth.middleware');
const ChatService = require('./services/chat.service');
const { setIO } = require('./realtime');

function attachSocket(httpServer, allowedOrigins) {
    const io = new Server(httpServer, {
        cors: { origin: allowedOrigins, credentials: true }
    });
    setIO(io);

    // Middleware to authenticate socket connections
    io.use(async (socket, next) => {
        try {
            const cookieHeader = socket.handshake.headers.cookie;
            if (!cookieHeader) {
                return next(new Error('Authentication failed: No cookies sent'));
            }

            const cookies = {};
            cookieHeader.split(';').forEach(c => {
                const parts = c.split('=');
                if (parts.length === 2) {
                    cookies[parts[0].trim()] = parts[1].trim();
                }
            });

            const token = cookies.token;
            if (!token) {
                return next(new Error('Authentication failed: Token not found'));
            }

            const decoded = jwt.verify(token, getAccessSecret());
            if (!(await isActiveUser(decoded.id))) {
                return next(new Error('Authentication failed: Account deactivated'));
            }
            socket.user = decoded;
            next();
        } catch (error) {
            console.error("Socket authentication error:", error.message);
            return next(new Error('Authentication failed: Invalid token'));
        }
    });

    io.on('connection', (socket) => {
        const userId = socket.user.id;
        console.log(`⚡ WebSocket connected: ${socket.id} (User: ${userId}, Role: ${socket.user.role})`);

        // Users join their personal room for custom/general real-time notifications
        socket.join(userId);

        // Only the jobseeker or employer of a room may use it.
        const isRoomMember = async (chatId) => {
            if (!chatId || typeof chatId !== 'string') return null;
            const room = await ChatService.getRoomById(chatId);
            if (!room || (room.jobseekerId !== userId && room.employerId !== userId)) return null;
            return room;
        };

        // Joining a specific chat room
        socket.on('join_chat', async (chatId) => {
            try {
                const room = await isRoomMember(chatId);
                if (!room) {
                    socket.emit('error', { message: "Chat room not found" });
                    return;
                }
                socket.join(chatId);
            } catch (error) {
                console.error("Error handling join_chat socket event:", error);
                socket.emit('error', { message: "Failed to join chat" });
            }
        });

        // Sending a message
        socket.on('send_message', async (data) => {
            const { chatId, message } = data || {};
            if (!chatId || typeof message !== 'string' || !message.trim()) return;
            if (message.length > 5000) {
                socket.emit('error', { message: "Message is too long" });
                return;
            }

            try {
                const room = await isRoomMember(chatId);
                if (!room) {
                    socket.emit('error', { message: "Chat room not found" });
                    return;
                }

                // Persist the message using ChatService
                const savedMessage = await ChatService.createMessage(chatId, userId, message.trim());

                // Broadcast the saved message to everyone in the room
                io.to(chatId).emit('receive_message', savedMessage);

                // Notify the other user (recipient)
                const recipientId = room.jobseekerId === userId ? room.employerId : room.jobseekerId;
                io.to(recipientId).emit('new_message_notification', {
                    chatId,
                    message: savedMessage
                });
            } catch (error) {
                console.error("Error handling send_message socket event:", error);
                socket.emit('error', { message: "Failed to send message" });
            }
        });

        // Typing status
        socket.on('typing', (data) => {
            const { chatId, isTyping } = data || {};
            // Only relay typing status for rooms this socket was allowed to join.
            if (!chatId || !socket.rooms.has(chatId)) return;
            socket.to(chatId).emit('user_typing', { chatId, userId, isTyping });
        });

        socket.on('disconnect', () => {
            console.log(`WebSocket disconnected: ${socket.id} (User: ${userId})`);
        });
    })

    return io;
}

module.exports = { attachSocket };
