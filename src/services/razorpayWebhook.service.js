const crypto = require("crypto");
const prisma = require("../config/db");
const Notify = require("./notificationEvents");

// Razorpay subscription event -> our PlanStatus.
// https://razorpay.com/docs/webhooks/subscriptions/
const EVENT_STATUS = {
    "subscription.authenticated": "AUTHENTICATED", // mandate set up, nothing charged yet
    "subscription.activated": "ACTIVE",
    "subscription.charged": "ACTIVE",
    "subscription.resumed": "ACTIVE",
    "subscription.pending": "PAST_DUE",            // renewal charge failed, Razorpay is retrying
    "subscription.halted": "PAST_DUE",             // all retries failed; user must update payment method
    "subscription.cancelled": "CANCELLED",
    "subscription.completed": "COMPLETED",
};

// CANCELLED and COMPLETED are final in Razorpay, so a late or replayed event must not revive them.
const TERMINAL = new Set(["CANCELLED", "COMPLETED"]);

// Decide the new status, or null to leave the record unchanged.
const nextStatus = (eventType, current) => {
    const target = EVENT_STATUS[eventType];
    if (!target || target === current) return null;
    if (TERMINAL.has(current)) return null;
    // "authenticated" can arrive after "activated" (or after checkout verification set ACTIVE);
    // it only moves a subscription forward from CREATED.
    if (target === "AUTHENTICATED" && current !== "CREATED") return null;
    return target;
};

const verifySignature = (rawBody, signature, secret) => {
    if (!secret || !signature || !Buffer.isBuffer(rawBody)) return false;
    const expected = Buffer.from(crypto.createHmac("sha256", secret).update(rawBody).digest("hex"));
    const received = Buffer.from(String(signature));
    return expected.length === received.length && crypto.timingSafeEqual(expected, received);
};

const toDate = (unixSeconds) => (unixSeconds ? new Date(unixSeconds * 1000) : undefined);

// Returns a short outcome string for logging. Never throws for events we can't apply:
// a non-2xx response makes Razorpay retry the same event over and over.
async function handleEvent(event) {
    const eventType = event?.event;

    if (eventType === "payment.failed") {
        // A failed renewal also fires subscription.pending / subscription.halted, which carry
        // the status change. A failed first checkout leaves the subscription CREATED, which is correct.
        const payment = event.payload?.payment?.entity;
        console.warn(`Razorpay payment failed: payment=${payment?.id} subscription=${payment?.subscription_id || "-"} reason=${payment?.error_description || payment?.error_reason || "unknown"}`);
        return "logged";
    }

    if (!EVENT_STATUS[eventType]) return "ignored";

    const subEntity = event.payload?.subscription?.entity;
    if (!subEntity?.id) return "no-subscription-entity";

    const existing = await prisma.subscriptions.findUnique({
        where: { razorpaySubId: subEntity.id },
        select: { id: true, status: true, userId: true },
    });
    if (!existing) {
        // e.g. the old Razorpay subscription cancelled during an upgrade, or one created outside this app.
        console.warn(`Razorpay webhook ${eventType} for unknown subscription ${subEntity.id}; acknowledged and skipped`);
        return "unknown-subscription";
    }

    const status = nextStatus(eventType, existing.status);
    const data = {};
    if (status) data.status = status;

    // Billing-cycle dates only move forward with a paid/active cycle.
    if ((status || existing.status) === "ACTIVE" && EVENT_STATUS[eventType] === "ACTIVE") {
        const start = toDate(subEntity.current_start);
        const end = toDate(subEntity.current_end);
        if (start) data.currentCycleStart = start;
        if (end) data.currentCycleEnd = end;
    }
    if (status === "CANCELLED" || status === "COMPLETED") data.cancelAtPeriodEnd = false;

    if (Object.keys(data).length === 0) return "no-change";

    // updateMany so a row deleted in between doesn't throw.
    const { count } = await prisma.subscriptions.updateMany({ where: { id: existing.id }, data });
    if (status && count === 1) await Notify.subscriptionChanged(existing.userId, status, existing.status);
    return status ? `${existing.status}->${status}` : "cycle-updated";
}

module.exports = { handleEvent, nextStatus, verifySignature, EVENT_STATUS };
