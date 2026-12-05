// In-app notifications: the bell in the CMS and web headers.
//
// Each notification is a row for one user. It is saved first and then pushed live
// over Socket.IO as `notification:new` (to the user's own room), so a user who is offline
// sees it on their next visit. Marking as read pushes `notification:read`, so other open
// tabs update their badge.
//
// What triggers a notification lives in notificationEvents.js.
const prisma = require("../config/db");
const NotificationModel = require("../models/notification.model");
const { emitToUsers } = require("../realtime");

const MAX_TITLE = 150;
const MAX_BODY = 2000;
const MAX_PAGE_SIZE = 50;
// Roles an admin can send an announcement to.
const ANNOUNCEMENT_ROLES = ["JOBSEEKER", "EMPLOYER", "TRAINING_CENTRE"];

const httpError = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const clip = (value, max) => {
    const text = typeof value === "string" ? value.trim() : "";
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const paging = ({ page, limit }) => {
    const take = Math.min(Math.max(parseInt(limit, 10) || 20, 1), MAX_PAGE_SIZE);
    const current = Math.max(parseInt(page, 10) || 1, 1);
    return { page: current, limit: take, skip: (current - 1) * take, take };
};

// Save one notification per user and push it live. Duplicated or empty ids are dropped.
// Returns the number of users notified.
async function notifyUsers(userIds, { type, title, body = null, link = null, announcementId = null }) {
    const ids = [...new Set((userIds || []).filter(Boolean))];
    if (ids.length === 0) return 0;
    const content = {
        type,
        title: clip(title, MAX_TITLE),
        body: body ? clip(body, MAX_BODY) : null,
        link: link || null,
        announcementId,
    };
    const createdAt = new Date();
    await NotificationModel.createForUsers(prisma, ids, content, createdAt);
    emitToUsers(ids, "notification:new", { ...content, createdAt });
    return ids.length;
}

async function notifyAdmins(content) {
    return notifyUsers(await NotificationModel.activeUserIds(["ADMIN"]), content);
}

async function list(userId, query = {}) {
    const { page, limit, skip, take } = paging(query);
    const unreadOnly = query.unread === "true" || query.unread === true;
    const { notifications, total, unreadCount } = await NotificationModel.list(userId, { skip, take, unreadOnly });
    return { notifications, total, unreadCount, page, limit };
}

const unreadCount = (userId) => NotificationModel.unreadCount(userId);

async function markRead(userId, id) {
    const changed = await NotificationModel.markRead(userId, id);
    if (changed === null) throw httpError(404, "Notification not found");
    if (changed) emitToUsers([userId], "notification:read", { ids: [id] });
    return { unreadCount: await unreadCount(userId) };
}

async function markAllRead(userId) {
    const count = await NotificationModel.markAllRead(userId);
    if (count > 0) emitToUsers([userId], "notification:read", { all: true });
    return { updated: count, unreadCount: 0 };
}

async function remove(userId, id) {
    if (!(await NotificationModel.remove(userId, id))) throw httpError(404, "Notification not found");
    emitToUsers([userId], "notification:read", { ids: [id] });
    return { unreadCount: await unreadCount(userId) };
}

// An admin sends a message to every active user in the chosen roles.
async function createAnnouncement(adminId, { title, body, roles }) {
    const cleanTitle = typeof title === "string" ? title.trim() : "";
    const cleanBody = typeof body === "string" ? body.trim() : "";
    if (!cleanTitle) throw httpError(400, "Title is required");
    if (cleanTitle.length > MAX_TITLE) throw httpError(400, `Title must be ${MAX_TITLE} characters or fewer`);
    if (!cleanBody) throw httpError(400, "Message is required");
    if (cleanBody.length > MAX_BODY) throw httpError(400, `Message must be ${MAX_BODY} characters or fewer`);
    const roleList = [...new Set(Array.isArray(roles) ? roles : [])];
    if (roleList.length === 0) throw httpError(400, "Choose at least one audience");
    if (roleList.some((role) => !ANNOUNCEMENT_ROLES.includes(role))) throw httpError(400, "Invalid audience");

    const recipients = await NotificationModel.activeUserIds(roleList);
    const createdAt = new Date();
    const content = { type: "ANNOUNCEMENT", title: cleanTitle, body: cleanBody, link: "/notifications" };

    // Saved together: the announcement never exists without its notifications.
    const announcement = await prisma.$transaction(async (tx) => {
        const created = await tx.announcement.create({
            data: { title: cleanTitle, body: cleanBody, roles: roleList, recipientCount: recipients.length, createdById: adminId },
        });
        await NotificationModel.createForUsers(tx, recipients, { ...content, announcementId: created.id }, createdAt);
        return created;
    }, { timeout: 60000 });

    emitToUsers(recipients, "notification:new", { ...content, announcementId: announcement.id, createdAt });
    return announcement;
}

async function listAnnouncements(query = {}) {
    const { page, limit, skip, take } = paging(query);
    const { announcements, total } = await NotificationModel.listAnnouncements({ skip, take });
    return {
        announcements: announcements.map(({ _count, ...a }) => ({ ...a, readCount: _count.notifications })),
        total, page, limit,
    };
}

module.exports = {
    ANNOUNCEMENT_ROLES,
    notifyUsers, notifyAdmins,
    list, unreadCount, markRead, markAllRead, remove,
    createAnnouncement, listAnnouncements,
};
