const NotificationService = require("../services/notification.service");

const fail = (res, error, fallback) => {
    const statusCode = error.statusCode || 500;
    if (statusCode === 500) console.error(fallback, error);
    return res.status(statusCode).json({ success: false, statusCode, message: statusCode === 500 ? fallback : error.message });
};

const ok = (res, message, data, statusCode = 200) =>
    res.status(statusCode).json({ success: true, statusCode, message, data });

const NotificationController = {
    // GET /notifications?page&limit&unread=true
    async list(req, res) {
        try {
            return ok(res, "Notifications fetched", await NotificationService.list(req.user.id, req.query));
        } catch (error) {
            return fail(res, error, "Failed to fetch notifications");
        }
    },

    // GET /notifications/unread-count
    async unreadCount(req, res) {
        try {
            return ok(res, "Unread count fetched", { unreadCount: await NotificationService.unreadCount(req.user.id) });
        } catch (error) {
            return fail(res, error, "Failed to fetch unread count");
        }
    },

    // PATCH /notifications/:id/read
    async markRead(req, res) {
        try {
            return ok(res, "Notification marked as read", await NotificationService.markRead(req.user.id, req.params.id));
        } catch (error) {
            return fail(res, error, "Failed to update notification");
        }
    },

    // POST /notifications/read-all
    async markAllRead(req, res) {
        try {
            return ok(res, "All notifications marked as read", await NotificationService.markAllRead(req.user.id));
        } catch (error) {
            return fail(res, error, "Failed to update notifications");
        }
    },

    // DELETE /notifications/:id
    async remove(req, res) {
        try {
            return ok(res, "Notification deleted", await NotificationService.remove(req.user.id, req.params.id));
        } catch (error) {
            return fail(res, error, "Failed to delete notification");
        }
    },

    // POST /announcements  { title, body, roles: ["JOBSEEKER", ...] }
    async createAnnouncement(req, res) {
        try {
            const announcement = await NotificationService.createAnnouncement(req.user.id, req.body || {});
            const n = announcement.recipientCount;
            return ok(res, `Announcement sent to ${n} user${n === 1 ? "" : "s"}`, announcement, 201);
        } catch (error) {
            return fail(res, error, "Failed to send announcement");
        }
    },

    // GET /announcements?page&limit
    async listAnnouncements(req, res) {
        try {
            return ok(res, "Announcements fetched", await NotificationService.listAnnouncements(req.query));
        } catch (error) {
            return fail(res, error, "Failed to fetch announcements");
        }
    },
};

module.exports = NotificationController;
