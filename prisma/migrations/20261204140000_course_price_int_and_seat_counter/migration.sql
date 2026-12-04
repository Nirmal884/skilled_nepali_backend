-- 1. courses.price: free text -> whole NPR (INTEGER).
--    Accepts values like '5000', 'NPR 5,000', 'Rs. 5000/-', '5000.00'.
--    Anything else (a range, 'Contact us', ...) stops the migration instead of being lost.
DO $$
DECLARE
    bad INTEGER;
BEGIN
    SELECT count(*) INTO bad
    FROM "courses"
    WHERE "price" IS NOT NULL
      AND btrim("price") <> ''
      AND "isFree" = false
      AND regexp_replace(regexp_replace(regexp_replace("price", '^[^0-9]+', ''), '[,[:space:]]', '', 'g'), '[^0-9]+$', '')
          !~ '^[0-9]+(\.[0-9]+)?$';

    IF bad > 0 THEN
        RAISE EXCEPTION '% paid course(s) have a price that is not a plain number. List paid prices with: SELECT id, "courseName", price FROM courses WHERE "isFree" = false AND price IS NOT NULL; fix them, then re-run.', bad;
    END IF;
END $$;

ALTER TABLE "courses"
    ALTER COLUMN "price" SET DATA TYPE INTEGER
    USING (
        CASE
            WHEN "isFree" = true OR "price" IS NULL OR btrim("price") = '' THEN NULL
            ELSE round(
                regexp_replace(regexp_replace(regexp_replace("price", '^[^0-9]+', ''), '[,[:space:]]', '', 'g'), '[^0-9]+$', '')::numeric
            )::INTEGER
        END
    );

-- 2. courses.seatsLeft: recompute from real enrollments (it was editable by hand).
--    PENDING, APPROVED and COMPLETED hold a seat; REJECTED and CANCELLED do not.
UPDATE "courses" c
SET "seatsLeft" = GREATEST(
    c."seats" - (
        SELECT count(*)
        FROM "course_enrollments" e
        WHERE e."courseId" = c."id"
          AND e."status" IN ('PENDING', 'APPROVED', 'COMPLETED')
    ),
    0
);

-- Backstop: the counter can never go negative, even if application code is wrong.
ALTER TABLE "courses"
    ADD CONSTRAINT "courses_seats_check" CHECK ("seats" >= 0 AND "seatsLeft" >= 0);
