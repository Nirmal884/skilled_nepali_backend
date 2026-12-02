-- The original relation migration referenced the internal plan ID, while the
-- existing subscriptions store Razorpay plan IDs. Preserve all historical
-- subscriptions by adding inactive legacy plan rows for orphaned plan IDs.
INSERT INTO "plans" (
    "id", "razorpayPlanId", "name", "description", "amount", "currency",
    "period", "interval", "planType", "forRole", "isActive", "features",
    "jobPostingLimit", "featuredJobCount", "hasResumeAccess", "hasDirectChat",
    "hasCandidateAccess", "employerVisibilityDuration", "searchVisibilityDuration",
    "createdAt", "updatedAt"
)
VALUES
    ('legacy-plan-TX96B5eTEFR5kd', 'plan_TX96B5eTEFR5kd', 'Elite Plan', 'Historical Razorpay plan retained to preserve existing subscription records.', 100000, 'INR', 'MONTHLY', 1, 'MONTHLY_ELITE', 'EMPLOYER', false, ARRAY[]::TEXT[], 5, 1, false, false, false, 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('legacy-plan-TGw0mEsbkNVMbg', 'plan_TGw0mEsbkNVMbg', 'Legacy Elite Plan', 'Historical Razorpay plan retained to preserve an existing subscription. Its original plan metadata is no longer available in the configured Razorpay account.', 0, 'INR', 'MONTHLY', 1, 'MONTHLY_ELITE', 'EMPLOYER', false, ARRAY[]::TEXT[], 5, 1, false, false, false, 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('legacy-plan-TGw8whLvp0JRb6', 'plan_TGw8whLvp0JRb6', 'Legacy Platinum Plan', 'Historical Razorpay plan retained to preserve an existing subscription. Its original plan metadata is no longer available in the configured Razorpay account.', 0, 'INR', 'YEARLY', 1, 'YEARLY_PLATINUM', 'EMPLOYER', false, ARRAY[]::TEXT[], 5, 1, false, false, false, 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('legacy-plan-TX9BMpWDDHn6gb', 'plan_TX9BMpWDDHn6gb', 'Platinum Plan', 'Historical Razorpay plan retained to preserve existing subscription records.', 149900, 'INR', 'MONTHLY', 1, 'MONTHLY_PLATINUM', 'EMPLOYER', false, ARRAY[]::TEXT[], 5, 1, false, false, false, 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("razorpayPlanId") DO NOTHING;

-- Subscriptions store Razorpay plan IDs, not the internal plan record IDs.
-- The original migration used this constraint name for the incorrect relation.
-- Drop it first so a clean Prisma shadow database can replay both migrations.
ALTER TABLE "subscriptions"
    DROP CONSTRAINT IF EXISTS "subscriptions_planId_fkey";

ALTER TABLE "subscriptions"
    ADD CONSTRAINT "subscriptions_planId_fkey"
    FOREIGN KEY ("planId") REFERENCES "plans"("razorpayPlanId")
    ON DELETE CASCADE ON UPDATE CASCADE;
