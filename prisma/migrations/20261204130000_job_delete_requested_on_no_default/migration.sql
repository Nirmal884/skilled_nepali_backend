-- deleteRequestedOn defaulted to now(), so every job got its creation time there.
-- It should be set only when the employer requests deletion.

-- AlterTable
ALTER TABLE "jobs" ALTER COLUMN "deleteRequestedOn" DROP DEFAULT;

-- Clear the fake dates on jobs with no pending delete request.
-- Jobs with a request (non-empty deletionReason) keep their date.
UPDATE "jobs"
SET "deleteRequestedOn" = NULL
WHERE "deletionReason" IS NULL OR "deletionReason" = '';
