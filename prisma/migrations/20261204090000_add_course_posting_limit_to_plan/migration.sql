-- Training centre plans previously reused "jobPostingLimit" as their course limit.
-- Give courses their own limit column.
ALTER TABLE "plans" ADD COLUMN "coursePostingLimit" INTEGER NOT NULL DEFAULT 5;

-- Keep any course limit an admin had already entered for a training centre plan
-- (stored in jobPostingLimit). Plans saved with 0 there keep the new default of 5.
UPDATE "plans"
SET "coursePostingLimit" = "jobPostingLimit"
WHERE "forRole" = 'TRAINING_CENTRE' AND "jobPostingLimit" > 0;
