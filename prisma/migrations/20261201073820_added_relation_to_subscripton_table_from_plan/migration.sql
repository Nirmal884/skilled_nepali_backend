-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("razorpayPlanId") ON DELETE CASCADE ON UPDATE CASCADE;
