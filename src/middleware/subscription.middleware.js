const prisma = require("../config/db");
const { getPlanLimitsForUser } = require("../utils/featureMatrix");
const { liveJobWhere } = require("../utils/jobSlots");

const checkSubscriptionFeature = (featureName) => {
    return async (req, res, next) => {
        try {
            const userId = req.user?.id;
            const role = req.user?.role;

            // Only EMPLOYER and TRAINING_CENTRE are subject to subscription checks
            if (role !== "EMPLOYER" && role !== "TRAINING_CENTRE") {
                return next();
            }

            // Fetch limits dynamically from Plan table in DB
            const { limits } = await getPlanLimitsForUser(userId, role);

            // Check boolean feature access
            if (typeof limits[featureName] === 'boolean' && !limits[featureName]) {
                return res.status(403).json({
                    success: false,
                    statusCode: 403,
                    code: "SUBSCRIPTION_REQUIRED",
                    message: `Upgrade to a premium plan to access this feature.`
                });
            }

            req.planLimits = limits;
            next();
        } catch (error) {
            next(error);
        }
    };
};

const checkPostingLimit = (postType) => {
    return async (req, res, next) => {
        try {
            const userId = req.user?.id;
            const role = req.user?.role;

            if (!["EMPLOYER", "TRAINING_CENTRE"].includes(role)) {
                return next();
            }

            // Editing a job that already holds a slot does not use a new one. Only skip the
            // limit when jobId is a live job owned by this user. Editing an expired or
            // rejected job re-submits it, so it must fit within the limit like a new post.
            // Courses are never edited through the create route.
            if (postType === 'job' && req.body?.jobId) {
                const ownedJob = await prisma.jobs.findFirst({
                    where: { ...liveJobWhere(userId), id: String(req.body.jobId) },
                    select: { id: true }
                });
                if (ownedJob) {
                    return next();
                }
            }

            // Fetch limits dynamically from Plan table in DB
            const { limits } = await getPlanLimitsForUser(userId, role);
            const limit = postType === 'job' ? limits.jobPostLimit : limits.courseLimit;

            if (postType === 'job') {
                // Only live jobs count; expired, rejected and deleted ones free their slot.
                const jobCount = await prisma.jobs.count({
                    where: liveJobWhere(userId)
                });
                if (jobCount >= limit) {
                    return res.status(403).json({
                        success: false,
                        statusCode: 403,
                        code: "POST_LIMIT_EXCEEDED",
                        message: `You have reached your limit of ${limit} active job post(s). Wait for a job to expire, remove one, or upgrade your plan to post more.`
                    });
                }
            } else if (postType === 'course') {
                const courseCount = await prisma.course.count({
                    where: { trainingCentreId: userId, deletedAt: null }
                });
                if (courseCount >= limit) {
                    return res.status(403).json({
                        success: false,
                        statusCode: 403,
                        code: "POST_LIMIT_EXCEEDED",
                        message: `You have reached your limit of ${limit} course(s). Upgrade your plan to post more.`
                    });
                }
            }

            next();
        } catch (error) {
            next(error);
        }
    };
};

module.exports = { checkSubscriptionFeature, checkPostingLimit };
