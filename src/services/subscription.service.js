const SubscriptionModel = require("../models/subscription.model");
const Notify = require("./notificationEvents");

const SubscriptionService = {
    async createSubscription(data) {
        const { subData, keyId, razorpaySubId } = await SubscriptionModel.createSubscription(data);
        return { subData, keyId, razorpaySubId };
    },

    async verifySubscription(data) {
        const before = data?.razorpay_subscription_id
            ? await SubscriptionModel.findUserSubscriptionStatus(data.userId, data.razorpay_subscription_id)
            : null;
        const updatedSub = await SubscriptionModel.verifySubscription(data);
        // Verifying twice is harmless, so only the first success notifies.
        if (before && before !== "ACTIVE" && updatedSub?.status === "ACTIVE") {
            await Notify.subscriptionChanged(updatedSub.userId, "ACTIVE", before);
        }
        return updatedSub;
    },

    async getUpgradeQuote(data) {
        return await SubscriptionModel.getUpgradeQuote(data);
    },

    async createUpgradeOrder(data) {
        return await SubscriptionModel.createUpgradeOrder(data);
    },

    async verifyUpgrade(data) {
        const result = await SubscriptionModel.verifyUpgrade(data);
        await Notify.subscriptionChanged(data.userId, "UPGRADED");
        return result;
    }
};

module.exports = SubscriptionService;