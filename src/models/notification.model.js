const prisma = require("../config/db");

// Rows are written in batches so one announcement to many users stays a few queries.
const INSERT_BATCH = 5000;

const NOTIFICATION_FIELDS = {
    id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true,
};

const NotificationModel = {
    async createForUsers(client, userIds, { type, title, body, link, announcementId }, createdAt) {
        for (let i = 0; i < userIds.length; i += INSERT_BATCH) {
            await client.notification.createMany({
                data: userIds.slice(i, i + INSERT_BATCH).map((userId) => ({
                    userId, type, title, body, link, announcementId, createdAt,
                })),
            });
        }
    },

    async list(userId, { skip, take, unreadOnly }) {
        const where = { userId, ...(unreadOnly ? { readAt: null } : {}) };
        const [notifications, total, unreadCount] = await prisma.$transaction([
            prisma.notification.findMany({
                where, select: NOTIFICATION_FIELDS, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take,
            }),
            prisma.notification.count({ where }),
            prisma.notification.count({ where: { userId, readAt: null } }),
        ]);
        return { notifications, total, unreadCount };
    },

    unreadCount(userId) {
        return prisma.notification.count({ where: { userId, readAt: null } });
    },

    async markRead(userId, id) {
        const { count } = await prisma.notification.updateMany({
            where: { id, userId, readAt: null }, data: { readAt: new Date() },
        });
        if (count === 1) return true;
        // Already read is fine; null means it isn't this user's.
        const exists = await prisma.notification.findFirst({ where: { id, userId }, select: { id: true } });
        return exists ? false : null;
    },

    async markAllRead(userId) {
        const { count } = await prisma.notification.updateMany({
            where: { userId, readAt: null }, data: { readAt: new Date() },
        });
        return count;
    },

    async remove(userId, id) {
        const { count } = await prisma.notification.deleteMany({ where: { id, userId } });
        return count === 1;
    },

    activeUserIds(roles) {
        return prisma.user.findMany({
            where: { role: { in: roles }, deletedAt: null },
            select: { id: true },
        }).then((rows) => rows.map((r) => r.id));
    },

    async listAnnouncements({ skip, take }) {
        const [announcements, total] = await prisma.$transaction([
            prisma.announcement.findMany({
                orderBy: { createdAt: "desc" }, skip, take,
                select: {
                    id: true, title: true, body: true, roles: true, recipientCount: true, createdAt: true,
                    createdBy: { select: { id: true, fullName: true } },
                    _count: { select: { notifications: { where: { readAt: { not: null } } } } },
                },
            }),
            prisma.announcement.count(),
        ]);
        return { announcements, total };
    },
};

module.exports = NotificationModel;
