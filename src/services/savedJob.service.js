const SavedJobModel = require("../models/savedJob.model");
const { gccCountryOptions } = require("../data/countryData");

const httpError = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const MAX_LIMIT = 50;

const isOpen = (job) =>
    !job.deletedAt && job.adminApprovalStatus === "APPROVED" && job.jobStatus === "ACTIVE" &&
    (!job.deadLine || job.deadLine >= new Date());

const SavedJobService = {
    // Only jobs that are open on the site can be saved.
    async save(userId, jobId) {
        const job = await SavedJobModel.findOpenJob(jobId);
        if (!job) throw httpError(404, "This job is not available");
        const saved = await SavedJobModel.save(userId, jobId);
        return { jobId, savedAt: saved.createdAt };
    },

    // Unsaving works even when the job has since closed or been removed.
    async remove(userId, jobId) {
        await SavedJobModel.remove(userId, jobId);
        return { jobId };
    },

    async list(userId, { page, limit, search }) {
        const take = Math.min(Math.max(parseInt(limit, 10) || 10, 1), MAX_LIMIT);
        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const term = typeof search === "string" ? search.trim().slice(0, 100) : "";
        const { items, count } = await SavedJobModel.list(userId, { skip: (pageNum - 1) * take, take, search: term });

        const data = items.map(({ createdAt, job }) => ({
            savedAt: createdAt,
            isOpen: isOpen(job),
            applicationStatus: job.jobApplications[0]?.status || null,
            job: {
                id: job.id,
                title: job.title,
                type: job.type,
                location: job.location,
                country: gccCountryOptions.find((c) => c.value === job.country)?.label || null,
                minSalary: job.minSalary,
                maxSalary: job.maxSalary,
                currency: job.currency,
                deadLine: job.deadLine,
                isUrgent: job.isUrgent,
                category: job.jobCategory?.categoryName || null,
                companyName: job.user?.companyName || job.user?.fullName || null,
                isVerified: Boolean(job.user?.isVerified),
            },
        }));
        return { data, count, page: pageNum, limit: take };
    },
};

module.exports = SavedJobService;
