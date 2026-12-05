const prisma = require("../config/db");
const { gccCountryOptions } = require("../data/countryData")
const JobModel = require("../models/job.model")
const ExcelJS = require("exceljs")
const { getPlanLimitsForUser } = require("../utils/featureMatrix");
const { sendEmailToAdminOnJobPosting, sendJobCreationMailToEmployer, sendAdminJobApprovalMail } = require("./emailSend.service");
const Notify = require("./notificationEvents");

// `savedBy` holds the signed-in user's save (if any); expose it as a plain flag.
const withSavedFlag = ({ savedBy, ...job }) => ({ ...job, isSaved: Array.isArray(savedBy) && savedBy.length > 0 });

const JobService = {
    async createJob(data) {
        const user = await prisma.user.findUnique({ where: { id: data.userId } });
        if (!user) {
            throw new Error("User not found");
        }
        if (!user.isAdminApproved) {
            throw new Error("Forbidden: Your account must be approved by the admin to post jobs");
        }

        if (data.isFeatured) {
            const { limits } = await getPlanLimitsForUser(data.userId, user.role);
            const featuredLimit = limits.featuredJobCount || 0;

            if (featuredLimit <= 0) {
                const error = new Error("Your current plan does not allow posting featured jobs. Please upgrade your plan.");
                error.code = "FEATURED_JOB_LIMIT_EXCEEDED";
                error.statusCode = 403;
                throw error;
            }

            const currentFeaturedCount = await prisma.jobs.count({
                where: {
                    userId: data.userId,
                    isFeatured: true,
                    deletedAt: null,
                    ...(data.jobId ? { id: { not: data.jobId } } : {})
                }
            });

            if (currentFeaturedCount >= featuredLimit) {
                const error = new Error(`You have reached your limit of ${featuredLimit} featured job(s). Upgrade your plan to feature more jobs.`);
                error.code = "FEATURED_JOB_LIMIT_EXCEEDED";
                error.statusCode = 403;
                throw error;
            }
        }

        const { jobData, isUpdated } = await JobModel.createJob(data)
        await sendEmailToAdminOnJobPosting(user.email, data.title, user.companyName, user.fullName)
        await sendJobCreationMailToEmployer(user.email, data.title, user.companyName, user.fullName)
        await Notify.jobSubmitted(jobData, { isUpdated })
        return { jobResponse: jobData, message: isUpdated ? "Job updated successfully" : "Job created successfully" }
    },

    // Admins may act on any job; employers only on their own. 404 hides other employers' jobs.
    async assertJobAccess(jobId, viewer) {
        const notFound = () => { const e = new Error("Job not found"); e.statusCode = 404; return e; };
        if (!jobId || !viewer) throw notFound();
        if (viewer.role !== 'ADMIN' && viewer.role !== 'EMPLOYER') {
            const e = new Error("Forbidden: Access denied"); e.statusCode = 403; throw e;
        }
        const job = await prisma.jobs.findFirst({
            where: { id: jobId, deletedAt: null },
            select: { userId: true }
        });
        if (!job || (viewer.role !== 'ADMIN' && job.userId !== viewer.id)) throw notFound();
    },

    // Only the employer who owns the job (or an admin) may change an application's status.
    async assertApplicationManageAccess(applicationId, viewer) {
        const notFound = () => { const e = new Error("Application not found"); e.statusCode = 404; return e; };
        if (!applicationId || !viewer) throw notFound();
        if (viewer.role !== 'ADMIN' && viewer.role !== 'EMPLOYER') {
            const e = new Error("Forbidden: Access denied"); e.statusCode = 403; throw e;
        }
        const application = await prisma.jobApplication.findUnique({
            where: { id: applicationId },
            select: { job: { select: { userId: true } } }
        });
        if (!application || (viewer.role !== 'ADMIN' && application.job?.userId !== viewer.id)) throw notFound();
    },

    async getJobById(jobId) {
        const job = await JobModel.getJobById(jobId)
        if (!job) throw new Error("Job not found")
        return job
    },

    async listAllJobs(userId, status, page, limit) {
        const { jobs, totalJobs } = await JobModel.listAllJobs(userId, status, Number(page), Number(limit))
        return { jobs, totalJobs, message: "Jobs fetched successfully" }
    },

    async listJobForDashboard(page, limit, userId) {
        const { jobs, totalJobs, activeJobs, pendingJobs, totalJobApplications, todaysApplications, usedJobSlots } = await JobModel.listJobForDashboard(Number(page), Number(limit), userId)
        return { jobs, totalJobs, activeJobs, pendingJobs, totalJobApplications, todaysApplications, usedJobSlots, message: "Jobs fetched successfully" }
    },

    async adminApproveJob(jobId, status, email, title, companyName, employerName) {
        const jobResponse = await JobModel.adminApproveJob(jobId, status)
        await sendAdminJobApprovalMail(status, email, title, companyName, employerName)
        await Notify.jobReviewed(jobResponse, status)
        return { jobResponse, message: "Job approved successfully" }
    },

    async deleteJobRequest(jobId, reason) {
        const jobResponse = await JobModel.deleteJobRequest(jobId, reason)
        await Notify.jobDeletionRequested(jobResponse)
        return { jobResponse, message: "Job deletion request sent successfully" }
    },

    async listDeleteRequestedJobs(page, limit) {
        const { jobs, totalJobs } = await JobModel.listDeleteRequestedJobs(page, limit)
        return { jobs, totalJobs, message: "Delete requested jobs fetched successfully" }
    },

    async approveDeletion(jobId) {
        const jobResponse = await JobModel.approveDeletion(jobId)
        await Notify.jobDeletionReviewed(jobResponse, true)
        return { jobResponse, message: "Job deletion approved successfully" }
    },

    async cancelDeletionRequest(jobId) {
        const jobResponse = await JobModel.cancelDeletionRequest(jobId)
        await Notify.jobDeletionReviewed(jobResponse, false)
        return { jobResponse, message: "Job deletion request cancelled successfully" }
    },

    async updateJobApplicationStatus(applicationId, status) {
        const ALLOWED = ['APPLIED', 'REVIEWING', 'SHORTLISTED', 'REJECTED', 'HIRED'];
        if (!ALLOWED.includes(status)) {
            const e = new Error("Invalid application status"); e.statusCode = 400; throw e;
        }
        const previous = await prisma.jobApplication.findUnique({ where: { id: applicationId }, select: { status: true } })
        const updatedApplication = await JobModel.updateJobApplicationStatus(applicationId, status)
        if (previous && previous.status !== status) await Notify.applicationStatusChanged(updatedApplication)
        return { updatedApplication, message: "Application status updated successfully" }
    },

    async listJobApplications(userId, page, limit, search, status, employerId) {
        const { jobApplications, count, inReviewCount, shortlistCount, rejectedCount } = await JobModel.listJobApplications(userId, Number(page), Number(limit), search, status, employerId)
        return { jobApplications, count, inReviewCount, shortlistCount, rejectedCount, message: "Job applications fetched successfully" }
    },

    // for web
    async listAllApprovedJobs(page, limit, search, isUrgent, freshersOnly, countryArray, jobCategoryArray, experienceArray, jobTypeArray, isRecommended, userId) {
        const { jobs, totalJobs } = await JobModel.listAllApprovedJobs(Number(page), Number(limit), search, isUrgent, freshersOnly, countryArray, jobCategoryArray, experienceArray, jobTypeArray, isRecommended, userId)
        return { jobs: jobs.map(withSavedFlag), totalJobs, message: "Jobs fetched successfully" }
    },

    async fetchJobById(jobId, userId) {
        const job = await JobModel.fetchJobById(jobId, userId)
        if (!job) throw new Error("Job not found")
        const countryName = gccCountryOptions.find((item) => item.value === job.country)
        return { job: withSavedFlag(job), countryName }
    },

    //expire jobs wich past deadline
    async expirePastDeadlineJob() {
        const result = await JobModel.expirePastDeadlineJob()
        return { result, message: "Jobs expired successfully" }
    },

    async applyJob(userId, jobId) {
        const jobApplication = await JobModel.applyJob(userId, jobId)
        await Notify.newApplication(jobApplication)
        return { jobApplication, message: "Job applied successfully" }
    },

    async downloadAppliedJobsExcel(userId, search, status, employerId) {
        const jobApplications = await JobModel.downloadAppliedJobsExcel(userId, search, status, employerId);

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Applications');

        worksheet.columns = [
            { header: 'SI NO', key: 'sl', width: 10, alignment: { horizontal: 'center' } },
            { header: 'Applicant Name', key: 'applicantName', width: 30 },
            { header: 'Phone', key: 'phone', width: 20 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Position', key: 'position', width: 35 },
            { header: 'Applied Date', key: 'appliedDate', width: 25 },
            { header: 'Status', key: 'status', width: 15 },
            { header: 'CV URL', key: 'cvUrl', width: 50 }
        ];

        worksheet.getRow(1).font = { bold: true };
        worksheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: '499A13' },
            color: { argb: 'FFFFFF' },
        };

        jobApplications.forEach((app, index) => {
            worksheet.addRow({
                sl: index + 1,
                applicantName: app.user?.fullName || '',
                phone: app.user?.phone || '',
                email: app.user?.email || '',
                position: app.job?.title || '',
                appliedDate: new Date(app.createdAt).toLocaleString('en-GB', {
                    day: '2-digit',
                    month: '2-digit',
                    year: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true
                }).toLowerCase(),
                status: app.status,
                cvUrl: app.resume || ''
            });
        });

        const buffer = await workbook.xlsx.writeBuffer();
        return { buffer, message: "Excel sheet generated successfully" };
    }
}

module.exports = JobService;