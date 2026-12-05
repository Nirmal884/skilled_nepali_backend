const prisma = require("../config/db");
const razorpay = require("../config/razorpay");
const crypto = require("crypto");

// Statuses where Razorpay may still charge the user. A user should have at most one of these.
const LIVE_STATUSES = ["AUTHENTICATED", "ACTIVE", "PAST_DUE"];

const SubscriptionModel = {
    async createSubscription(data) {
        const keyId = process.env.PAYMENT_GATEWAY_KEY_ID;

        // Subscriptions keep their history: every attempt is its own row.
        const blockingSub = await prisma.subscriptions.findFirst({
            where: { userId: data.userId, status: { in: ["ACTIVE", "AUTHENTICATED"] } },
            orderBy: { createdAt: "desc" }
        });

        if (blockingSub) {
            throw new Error("User already has an active subscription.");
        }
        const isYearly = data?.planType?.includes('YEARLY');

        const razorpaySubscription = await razorpay.subscriptions.create({
            plan_id: data?.planId,
            total_count: isYearly ? 10 : 100,
            quantity: 1,
            customer_notify: 0
        });


        const newSubFields = {
            razorpaySubId: razorpaySubscription.id,
            planId: data.planId,
            planType: data.planType,
            status: "CREATED",
            cancelAtPeriodEnd: false,
            currentCycleStart: null,
            currentCycleEnd: null,
        };

        // Reuse an abandoned checkout (never paid) instead of piling up empty rows.
        // Paid, cancelled and completed subscriptions are never overwritten.
        const abandoned = await prisma.subscriptions.findFirst({
            where: { userId: data.userId, status: "CREATED" },
            orderBy: { createdAt: "desc" }
        });

        const subData = abandoned
            ? await prisma.subscriptions.update({ where: { id: abandoned.id }, data: newSubFields })
            : await prisma.subscriptions.create({ data: { userId: data.userId, ...newSubFields } });

        return { subData, keyId, razorpaySubId: razorpaySubscription.id };
    },

    // Status of one of the user's own subscriptions, or null.
    async findUserSubscriptionStatus(userId, razorpaySubId) {
        const sub = await prisma.subscriptions.findFirst({
            where: { razorpaySubId, userId },
            select: { status: true }
        });
        return sub?.status || null;
    },

    async verifySubscription(data) {
        const { userId, razorpay_subscription_id, razorpay_payment_id, razorpay_signature } = data;

        if (!razorpay_subscription_id) {
            throw new Error('Subscription ID is required');
        }

        // Only the user who started this checkout may complete it.
        const pendingSub = await prisma.subscriptions.findFirst({
            where: { razorpaySubId: razorpay_subscription_id, userId }
        });
        if (!pendingSub) {
            throw new Error("Subscription not found");
        }

        // Verifying twice (e.g. a retried request) is harmless.
        if (pendingSub.status === "ACTIVE") {
            return pendingSub;
        }
        // Only a checkout that has not finished can be completed. This stops an old payment's
        // signature from being replayed to revive a CANCELLED, COMPLETED or PAST_DUE subscription.
        if (!["CREATED", "AUTHENTICATED"].includes(pendingSub.status)) {
            throw new Error(`Subscription cannot be activated (status: ${pendingSub.status})`);
        }

        // 1. Proof of payment, part one: the signature Razorpay Checkout returns after a successful payment.
        //    HMAC-SHA256 of "<payment_id>|<subscription_id>" with our key secret. Required, never optional.
        if (!razorpay_payment_id || !razorpay_signature) {
            throw new Error("Payment verification details missing");
        }
        const secret = process.env.PAYMENT_GATEWAY_KEY_SECRET;
        if (!secret) {
            throw new Error("Payment gateway is not configured");
        }
        const expected = Buffer.from(
            crypto.createHmac("sha256", secret)
                .update(`${razorpay_payment_id}|${razorpay_subscription_id}`)
                .digest("hex")
        );
        const received = Buffer.from(String(razorpay_signature));
        if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
            throw new Error("Invalid subscription payment signature");
        }

        // 2. Proof of payment, part two: Razorpay's own view of the subscription.
        let razorpaySub = null;
        try {
            razorpaySub = await razorpay.subscriptions.fetch(razorpay_subscription_id);
        } catch (fetchErr) {
            // The signature already proves payment. The webhook will fill in exact cycle dates later.
            console.warn("Could not fetch subscription from Razorpay API:", fetchErr.message);
        }

        if (razorpaySub) {
            const rzpStatus = String(razorpaySub.status || "").toLowerCase();
            // Right after checkout Razorpay reports "authenticated" or "active". Anything else
            // (created, pending, halted, cancelled, completed, expired) is not a paid, running subscription.
            if (!["active", "authenticated"].includes(rzpStatus)) {
                throw new Error(`Subscription is not active (status: ${razorpaySub.status || "unknown"})`);
            }
            // The paid subscription must be for the plan this checkout was created with.
            if (razorpaySub.plan_id && razorpaySub.plan_id !== pendingSub.planId) {
                throw new Error("Subscription plan does not match");
            }
        }

        const currentCycleStart = razorpaySub?.current_start
            ? new Date(razorpaySub.current_start * 1000)
            : new Date();

        const currentCycleEnd = razorpaySub?.current_end
            ? new Date(razorpaySub.current_end * 1000)
            : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

        const updateSub = await prisma.subscriptions.update({
            where: { id: pendingSub.id },
            data: {
                status: 'ACTIVE',
                currentCycleStart: currentCycleStart,
                currentCycleEnd: currentCycleEnd
            }
        });

        await this.supersedeOtherLiveSubscriptions(userId, pendingSub.id);

        return updateSub;
    },

    // A new paid subscription replaces any older one still able to charge (e.g. PAST_DUE after a failed renewal).
    // Cancel those in Razorpay and close them here, so the user is never billed twice.
    async supersedeOtherLiveSubscriptions(userId, keepId) {
        const others = await prisma.subscriptions.findMany({
            where: { userId, id: { not: keepId }, status: { in: LIVE_STATUSES } },
            select: { id: true, razorpaySubId: true }
        });
        for (const old of others) {
            try {
                await razorpay.subscriptions.cancel(old.razorpaySubId);
            } catch (err) {
                console.error(`Could not cancel superseded Razorpay subscription ${old.razorpaySubId} - cancel it manually (user ${userId})`, err?.error || err?.message || err);
            }
            await prisma.subscriptions.update({
                where: { id: old.id },
                data: { status: "CANCELLED", cancelAtPeriodEnd: false }
            });
        }
    },

    async getUpgradeQuote(data) {
        const { userId, targetPlanId, targetPlanType } = data;

        const activeSub = await prisma.subscriptions.findFirst({
            where: { userId, status: "ACTIVE" },
            orderBy: { createdAt: "desc" }
        });

        if (!activeSub) {
            throw new Error("No active subscription found to upgrade");
        }

        const currentPlan = await prisma.plan.findFirst({
            where: {
                OR: [
                    { id: activeSub.planId },
                    { razorpayPlanId: activeSub.planId },
                    { planType: activeSub.planType }
                ]
            }
        });

        const targetPlan = await prisma.plan.findFirst({
            where: {
                OR: [
                    ...(targetPlanId ? [{ id: targetPlanId }, { razorpayPlanId: targetPlanId }] : []),
                    ...(targetPlanType ? [{ planType: targetPlanType }] : [])
                ]
            }
        });

        if (!targetPlan) {
            throw new Error("Target plan not found");
        }

        if (!currentPlan) {
            throw new Error("Current active plan details not found");
        }

        if (currentPlan.id === targetPlan.id || currentPlan.planType === targetPlan.planType) {
            throw new Error("You are already subscribed to this plan");
        }

        const now = new Date();
        const cycleStart = activeSub.currentCycleStart ? new Date(activeSub.currentCycleStart) : new Date(activeSub.createdAt);
        const cycleEnd = activeSub.currentCycleEnd ? new Date(activeSub.currentCycleEnd) : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

        const totalCycleMs = Math.max(1, cycleEnd.getTime() - cycleStart.getTime());
        const remainingMs = Math.max(0, cycleEnd.getTime() - now.getTime());

        // Calculate unused credit in paise
        const unusedRatio = remainingMs / totalCycleMs;
        const unusedCreditPaise = Math.round(currentPlan.amount * unusedRatio);

        // Net amount to pay today in paise
        const amountToPayInPaise = Math.max(0, targetPlan.amount - unusedCreditPaise);

        return {
            currentPlan: {
                name: currentPlan.name,
                planType: currentPlan.planType,
                amount: currentPlan.amount / 100,
                currentCycleStart: cycleStart,
                currentCycleEnd: cycleEnd,
            },
            targetPlan: {
                id: targetPlan.id,
                razorpayPlanId: targetPlan.razorpayPlanId,
                name: targetPlan.name,
                planType: targetPlan.planType,
                amount: targetPlan.amount / 100,
                period: targetPlan.period,
            },
            remainingDays: Math.ceil(remainingMs / (1000 * 60 * 60 * 24)),
            unusedCredit: unusedCreditPaise / 100,
            unusedCreditPaise: unusedCreditPaise,
            amountToPayToday: amountToPayInPaise / 100,
            amountToPayInPaise: amountToPayInPaise,
        };
    },

    async createUpgradeOrder(data) {
        const { userId, targetPlanId, targetPlanType } = data;
        const quote = await this.getUpgradeQuote({ userId, targetPlanId, targetPlanType });

        const keyId = process.env.PAYMENT_GATEWAY_KEY_ID;

        // If amount to pay is 0 (e.g. credit completely covers new plan)
        if (quote.amountToPayInPaise <= 0) {
            return {
                isFreeUpgrade: true,
                quote,
                keyId
            };
        }

        const razorpayOrder = await razorpay.orders.create({
            amount: quote.amountToPayInPaise,
            currency: "INR",
            receipt: `upg_${userId.slice(0, 8)}_${Date.now()}`,
            notes: {
                userId,
                targetPlanId: quote.targetPlan.id,
                targetPlanType: quote.targetPlan.planType,
                action: "SUBSCRIPTION_UPGRADE"
            }
        });

        return {
            orderId: razorpayOrder.id,
            amount: quote.amountToPayToday,
            amountInPaise: quote.amountToPayInPaise,
            currency: razorpayOrder.currency,
            quote,
            keyId
        };
    },

    async verifyUpgrade(data) {
        const { userId, razorpay_order_id, razorpay_payment_id, razorpay_signature, targetPlanId, targetPlanType } = data;

        const quote = await this.getUpgradeQuote({ userId, targetPlanId, targetPlanType });

        if (quote.amountToPayInPaise > 0) {
            if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
                throw new Error("Payment verification details missing");
            }

            const secret = process.env.PAYMENT_GATEWAY_KEY_SECRET;
            const generatedSignature = crypto
                .createHmac("sha256", secret)
                .update(`${razorpay_order_id}|${razorpay_payment_id}`)
                .digest("hex");

            if (generatedSignature !== razorpay_signature) {
                throw new Error("Invalid payment signature");
            }
        }

        const activeSub = await prisma.subscriptions.findFirst({
            where: { userId, status: "ACTIVE" },
            orderBy: { createdAt: "desc" }
        });
        if (!activeSub) {
            throw new Error("No active subscription found to upgrade");
        }
        const oldRazorpaySubId = activeSub.razorpaySubId;

        // Undo a paid upgrade that could not be completed, so the user is not charged for nothing.
        const refundUpgradePayment = async (reason) => {
            if (quote.amountToPayInPaise <= 0 || !razorpay_payment_id) return;
            try {
                await razorpay.payments.refund(razorpay_payment_id, {
                    amount: quote.amountToPayInPaise,
                    notes: { userId, reason: String(reason).slice(0, 200), action: "SUBSCRIPTION_UPGRADE_FAILED" }
                });
            } catch (refundErr) {
                console.error(`UPGRADE REFUND FAILED - refund manually: payment=${razorpay_payment_id} user=${userId}`, refundErr?.error || refundErr?.message || refundErr);
            }
        };

        const failUpgrade = async (logMessage, cause) => {
            console.error(logMessage, cause?.error || cause?.message || cause);
            await refundUpgradePayment(logMessage);
            const error = new Error(quote.amountToPayInPaise > 0
                ? "We could not complete the upgrade. Your payment is being refunded and your current plan is unchanged."
                : "We could not complete the upgrade. Your current plan is unchanged.");
            error.statusCode = 502;
            throw error;
        };

        // Order matters. The old Razorpay subscription is cancelled LAST, after the DB points at the new one:
        // its "subscription.cancelled" webhook then matches no row and is ignored, instead of cancelling the new plan.

        // 1. Create the new Razorpay recurring subscription. Without it there is nothing to renew, so stop here.
        const isYearly = quote.targetPlan.planType?.includes("YEARLY");
        let newRzpSub;
        try {
            newRzpSub = await razorpay.subscriptions.create({
                plan_id: quote.targetPlan.razorpayPlanId,
                total_count: isYearly ? 10 : 100,
                quantity: 1,
                customer_notify: 0
            });
        } catch (subErr) {
            await failUpgrade("Upgrade: could not create Razorpay subscription:", subErr);
        }
        if (!newRzpSub?.id) {
            await failUpgrade("Upgrade: Razorpay returned no subscription id", newRzpSub);
        }

        const now = new Date();
        const durationDays = quote.targetPlan.period === 'yearly' || quote.targetPlan.planType.includes('YEARLY') ? 365 : 30;
        const newCycleEnd = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

        // 2. Point the DB at the new subscription. Matching on the old id makes a concurrent second upgrade fail
        //    here instead of silently overwriting this one.
        let updatedSub;
        try {
            const { count } = await prisma.subscriptions.updateMany({
                where: { id: activeSub.id, razorpaySubId: oldRazorpaySubId },
                data: {
                    razorpaySubId: newRzpSub.id,
                    planId: quote.targetPlan.razorpayPlanId || quote.targetPlan.id,
                    planType: quote.targetPlan.planType,
                    status: "ACTIVE",
                    currentCycleStart: now,
                    currentCycleEnd: newCycleEnd,
                    cancelAtPeriodEnd: false
                }
            });
            if (count !== 1) throw new Error("Subscription changed during upgrade");
            updatedSub = await prisma.subscriptions.findUnique({ where: { id: activeSub.id } });
        } catch (dbErr) {
            try {
                await razorpay.subscriptions.cancel(newRzpSub.id);
            } catch (cancelErr) {
                console.error(`Upgrade rollback: could not cancel new Razorpay subscription ${newRzpSub.id}`, cancelErr?.error || cancelErr?.message);
            }
            await failUpgrade("Upgrade: could not save new subscription:", dbErr);
        }

        // 3. Cancel the old Razorpay subscription. The upgrade is already done, so a failure here is only logged.
        //    It must still be cancelled by hand, or the user is billed twice at the next renewal.
        if (oldRazorpaySubId && oldRazorpaySubId !== newRzpSub.id) {
            try {
                await razorpay.subscriptions.cancel(oldRazorpaySubId);
            } catch (err) {
                console.error(`UPGRADE: old Razorpay subscription ${oldRazorpaySubId} NOT cancelled - cancel it manually (user ${userId})`, err?.error || err?.message || err);
            }
        }

        return updatedSub;
    }
};

module.exports = SubscriptionModel;