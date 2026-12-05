-- Email confirmation for new accounts.
ALTER TABLE "user_profiles"
    ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
    ADD COLUMN "emailVerificationTokenHash" TEXT,
    ADD COLUMN "emailVerificationExpiry" TIMESTAMP(3),
    ADD COLUMN "emailVerificationSentAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "user_profiles_emailVerificationTokenHash_key"
    ON "user_profiles"("emailVerificationTokenHash");

-- Accounts that existed before this feature keep working: treat their email as confirmed.
UPDATE "user_profiles" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;
