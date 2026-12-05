// Plans and Razorpay subscriptions. Razorpay webhooks are in routes/webhooks.js.
const express = require('express');
const { authenticate, authorize, blockImpersonatedSession } = require('../../middleware/auth.middleware');
const SubscriptionController = require('../../controllers/subscription.controller');
const PlanController = require('../../controllers/plan.controller');

const router = express.Router();

//subscription route
router.post('/create-subscription', authenticate, blockImpersonatedSession, SubscriptionController.createSubscription)

//verify subscription
router.post('/verify-subscription', authenticate, blockImpersonatedSession, SubscriptionController.verifySubscription)

//subscription upgrade routes
router.post('/subscription/upgrade-quote', authenticate, blockImpersonatedSession, SubscriptionController.getUpgradeQuote)
router.post('/subscription/create-upgrade-order', authenticate, blockImpersonatedSession, SubscriptionController.createUpgradeOrder)
router.post('/subscription/verify-upgrade', authenticate, blockImpersonatedSession, SubscriptionController.verifyUpgrade)

//plan routes
router.post('/create-plan', authenticate, authorize('ADMIN'), PlanController.createPlan)
router.patch('/toggle-plan-status/:id', authenticate, authorize('ADMIN'), PlanController.togglePlanStatus)
router.get('/get-plans', PlanController.getPlans)
router.get('/get-user-subscriptions',authenticate,authorize('ADMIN'),PlanController.getAllSubscriptionList)

module.exports = router;
