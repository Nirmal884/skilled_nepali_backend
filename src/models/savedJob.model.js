const prisma = require("../config/db");

// What "open for applications" means on the public site (same as the jobs list).
const OPEN_JOB = { adminApprovalStatus: "APPROVED", jobStatus: "ACTIVE", deletedAt: null };

const SavedJobModel = {
    OPEN_JOB,

    async findOpenJob(jobId) {
        return prisma.jobs.findFirst({ where: { id: jobId, ...OPEN_JOB }, select: { id: true } });
    },

    // Idempotent: saving twice keeps the first save.
    async save(userId, jobId) {
        return prisma.savedJob.upsert({
            where: { userId_jobId: { userId, jobId } },
            create: { userId, jobId },
            update: {},
        });
    },

    async remove(userId, jobId) {
        const { count } = await prisma.savedJob.deleteMany({ where: { userId, jobId } });
        return count;
    },

    async list(userId, { skip, take, search }) {
        const where = {
            userId,
            ...(search ? { job: { title: { contains: search, mode: "insensitive" } } } : {}),
        };
        const [items, count] = await prisma.$transaction([
            prisma.savedJob.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip,
                take,
                select: {
                    createdAt: true,
                    job: {
                        select: {
                            id: true,
                            title: true,
                            type: true,
                            country: true,
                            location: true,
                            minSalary: true,
                            maxSalary: true,
                            currency: true,
                            deadLine: true,
                            isUrgent: true,
                            jobStatus: true,
                            adminApprovalStatus: true,
                            deletedAt: true,
                            jobCategory: { select: { categoryName: true } },
                            user: { select: { companyName: true, fullName: true, isVerified: true } },
                            jobApplications: { where: { userId }, select: { status: true }, take: 1 },
                        },
                    },
                },
            }),
            prisma.savedJob.count({ where }),
        ]);
        return { items, count };
    },
};

module.exports = SavedJobModel;
