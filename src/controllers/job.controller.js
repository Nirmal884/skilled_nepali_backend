const JobService = require("../services/job.service");

const forbidden = (message = "Forbidden: Access denied") => {
    const error = new Error(message);
    error.statusCode = 403;
    return error;
};

// Employers only see their own jobs; admins may filter by any userId; others are refused.
const resolveJobOwnerFilter = (req) => {
    const { role, id } = req.user;
    if (role === 'ADMIN') return req.query.userId;
    if (role === 'EMPLOYER') return id;
    throw forbidden();
};

// Jobseekers see only their own applications, employers only applications to their own jobs.
const resolveApplicationFilter = (req) => {
    const { role, id } = req.user;
    if (role === 'ADMIN') return { userId: req.query.userId, employerId: req.query.employerId };
    if (role === 'EMPLOYER') return { userId: req.query.userId, employerId: id };
    if (role === 'JOBSEEKER') return { userId: id, employerId: undefined };
    throw forbidden();
};

const sendError = (res, error) => {
    console.error("Error:", error);
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
        success: false,
        statusCode,
        code: error.code,
        message: error?.message || "Internal server error"
    });
};

const JobController = {
    async createJob(req, res) {
        try {
            const { role, id } = req.user;
            if (role !== 'EMPLOYER' && role !== 'ADMIN') throw forbidden();
            const data = { ...req.body };
            // Employers always post as themselves; only admins may post on behalf of another user.
            if (role !== 'ADMIN' || !data.userId) data.userId = id;
            if (data.jobId) await JobService.assertJobAccess(data.jobId, req.user);
            const { jobResponse, message } = await JobService.createJob(data)
            return res.status(200).json({
                success: true,
                data: jobResponse,
                message: message
            })
        } catch (error) {
            console.error("Error:", error)
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                code: error.code,
                message: error?.message || "Internal server error"
            })
        }
    },

    async listAllJobs(req, res) {
        try {
            const { status, page, limit } = req.query;
            const userId = resolveJobOwnerFilter(req);
            const { jobs, totalJobs, message } = await JobService.listAllJobs(userId, status, page, limit)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobs,
                count: totalJobs,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async listJobForDashboard(req, res) {
        try {
            const { page, limit } = req.query;
            const userId = resolveJobOwnerFilter(req);
            const { jobs, totalJobs, activeJobs, pendingJobs, totalJobApplications, todaysApplications, usedJobSlots, message } = await JobService.listJobForDashboard(Number(page), Number(limit), userId)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobs,
                totalJobs: totalJobs,
                activeJobs: activeJobs,
                pendingJobs: pendingJobs,
                totalJobApplications: totalJobApplications,
                todaysApplications: todaysApplications,
                usedJobSlots: usedJobSlots,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async adminApproveJob(req, res) {
        try {
            const { jobId, status, email, title, companyName, employerName } = req.body;
            const { jobResponse, message } = await JobService.adminApproveJob(jobId, status, email, title, companyName, employerName)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobResponse,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async getJobById(req, res) {
        try {
            const { id } = req.params;
            await JobService.assertJobAccess(id, req.user);
            const job = await JobService.getJobById(id);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: job,
                message: "Job fetched successfully"
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async deleteJobRequest(req, res) {
        try {
            const { jobId, reason } = req.body;
            await JobService.assertJobAccess(jobId, req.user);
            const { jobResponse, message } = await JobService.deleteJobRequest(jobId, reason)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobResponse,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async listDeleteRequestedJobs(req, res) {
        try {
            const { page, limit } = req.query;
            const { jobs, totalJobs, message } = await JobService.listDeleteRequestedJobs(Number(page), Number(limit))
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobs,
                count: totalJobs,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async approveDeletion(req, res) {
        try {
            const { jobId } = req.body;
            const { jobResponse, message } = await JobService.approveDeletion(jobId)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobResponse,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async cancelDeletionRequest(req, res) {
        try {
            const { jobId } = req.body;
            const { jobResponse, message } = await JobService.cancelDeletionRequest(jobId)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobResponse,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async listJobApplications(req, res) {
        try {
            const { page, limit, search, status } = req.query;
            const { userId, employerId } = resolveApplicationFilter(req);
            const statusFilter = status || req.query['status[]'];
            const { jobApplications, count, inReviewCount, shortlistCount, rejectedCount, message } = await JobService.listJobApplications(userId, Number(page), Number(limit), search, statusFilter, employerId)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobApplications,
                count: count,
                inReviewCount: inReviewCount,
                shortlistCount: shortlistCount,
                rejectedCount: rejectedCount,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async updateJobApplicationStatus(req, res) {
        try {
            const { applicationId, status } = req.body;
            await JobService.assertApplicationManageAccess(applicationId, req.user);
            const { updatedApplication, message } = await JobService.updateJobApplicationStatus(applicationId, status)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: updatedApplication,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    // for web
    async listAllApprovedJobs(req, res) {
        try {
            const { page, limit, search, isUrgent, freshersOnly, isRecommended, "countries[]": countryArray, "jobCategories[]": jobCategoryArray, "experience[]": experienceArray, "jobType[]": jobTypeArray } = req.query;
            const userId = req.user?.id;
            const { jobs, totalJobs, message } = await JobService.listAllApprovedJobs(Number(page), Number(limit), search, isUrgent, freshersOnly, countryArray, jobCategoryArray, experienceArray, jobTypeArray, isRecommended, userId)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobs,
                count: totalJobs,
                message: message
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async fetchJobById(req, res) {
        try {
            const { jobId } = req.params;
            const userId = req.user?.id;
            const { job, countryName } = await JobService.fetchJobById(jobId, userId)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: { ...job, countryName: countryName.label },
                message: "Job fetched successfully"
            })
        } catch (error) {
            return sendError(res, error)
        }
    },

    async applyJob(req, res) {
        try {
            const { jobId } = req.body;
            const userId = req.user.id;
            const { jobApplication, message } = await JobService.applyJob(userId, jobId)
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: jobApplication,
                message: message
            })
        } catch (error) {
            if (error.code === "PROFILE_INCOMPLETE") {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: error.message,
                    missingFields: error.missingFields
                });
            }

            if (error.code === "ALREADY_APPLIED") {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: error.message,
                });
            }

            console.error("Error:", error)
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error?.message || "Internal server error"
            })
        }
    },

    async downloadAppliedJobsExcel(req, res) {
        try {
            const { search, status } = req.query;
            const { userId, employerId } = resolveApplicationFilter(req);
            const statusFilter = status || req.query['status[]'];

            const { buffer } = await JobService.downloadAppliedJobsExcel(userId, search, statusFilter, employerId);

            res.setHeader(
                'Content-Type',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            );
            res.setHeader(
                'Content-Disposition',
                'attachment; filename=applied-jobs.xlsx'
            );

            return res.status(200).send(buffer);
        } catch (error) {
            return sendError(res, error);
        }
    }
}

module.exports = JobController;