// Employer and jobseeker chat rooms. Live messages go over Socket.IO (src/socket.js).
const express = require('express');
const { requireApproved } = require('../../middleware/approval.middleware');
const { authenticate } = require('../../middleware/auth.middleware');
const ChatController = require('../../controllers/chat.controller');
const { checkSubscriptionFeature } = require('../../middleware/subscription.middleware');

const router = express.Router();

// Chat routes
router.post('/chat/room', authenticate, requireApproved, checkSubscriptionFeature('hasDirectChat'), ChatController.getOrCreateRoom);
router.get('/chat/rooms', authenticate, ChatController.getUserRooms);
router.get('/chat/rooms/:roomId/messages', authenticate, ChatController.getRoomMessages);

module.exports = router;
