// In-app notifications for every signed-in user, and announcements admins send to whole roles.
// New notifications are also pushed live over Socket.IO (`notification:new`, see src/realtime.js).
const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const NotificationController = require('../../controllers/notification.controller');

const router = express.Router();

router.get('/notifications', authenticate, NotificationController.list);
router.get('/notifications/unread-count', authenticate, NotificationController.unreadCount);
router.post('/notifications/read-all', authenticate, NotificationController.markAllRead);
router.patch('/notifications/:id/read', authenticate, NotificationController.markRead);
router.delete('/notifications/:id', authenticate, NotificationController.remove);

router.get('/announcements', authenticate, authorize('ADMIN'), NotificationController.listAnnouncements);
router.post('/announcements', authenticate, authorize('ADMIN'), NotificationController.createAnnouncement);

module.exports = router;
