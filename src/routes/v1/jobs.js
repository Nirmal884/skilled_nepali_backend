// Job categories, jobs, job applications and job deletion requests.
const express = require('express');
const JobCategoryController = require('../../controllers/jobCategory.controller');
const { requireApproved } = require('../../middleware/approval.middleware');
const { authenticate, optionalAuthenticate, authorize } = require('../../middleware/auth.middleware');
const JobController = require('../../controllers/job.controller');
const { checkPostingLimit, checkSubscriptionFeature } = require('../../middleware/subscription.middleware');

const router = express.Router();

// Some job controllers read the id from the body. Copy the path id there so they work unchanged.
const idToBody = (field) => (req, res, next) => {
    req.body = { ...(req.body || {}), [field]: req.params.id };
    next();
};

// job category routes
router.post('/create-job-category', authenticate, authorize('ADMIN'), JobCategoryController.createJobCategory)
router.put('/update-job-category/:id', authenticate, authorize('ADMIN'), JobCategoryController.updateJobCategory);
router.delete('/delete-job-category/:id', authenticate, authorize('ADMIN'), JobCategoryController.deleteJobCategory);
router.get('/get-job-categories', JobCategoryController.getAllJobCategories);
router.get('/get-countries', JobCategoryController.getCountries);

// job routes
router.post('/create-job', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), checkPostingLimit('job'), JobController.createJob)
router.get('/get-all-jobs', authenticate, authorize('EMPLOYER', 'ADMIN'), JobController.listAllJobs)
router.get('/get-job-for-dashboard', authenticate, authorize('EMPLOYER', 'ADMIN'), JobController.listJobForDashboard)
router.get('/get-job/:id', authenticate, authorize('EMPLOYER', 'ADMIN'), JobController.getJobById)
router.post('/admin-approve-job', authenticate, authorize('ADMIN'), JobController.adminApproveJob)
router.get('/list-delete-requested-jobs', authenticate, authorize('ADMIN'), JobController.listDeleteRequestedJobs)
router.post('/approve-job-deletion', authenticate, authorize('ADMIN'), JobController.approveDeletion)
router.get('/list-all-verified-jobs', optionalAuthenticate, JobController.listAllApprovedJobs)
router.get('/fetch-job-by-id/:jobId', optionalAuthenticate, JobController.fetchJobById)
router.post('/apply-job', authenticate, authorize('JOBSEEKER'), JobController.applyJob)

// job applications (the employer's or admin's view)
router.get('/job-applications', authenticate, requireApproved, JobController.listJobApplications);
router.get('/job-applications/export', authenticate, requireApproved, checkSubscriptionFeature('hasExcelDownloads'), JobController.downloadAppliedJobsExcel);
router.patch('/job-applications/:id/status', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), idToBody('applicationId'), JobController.updateJobApplicationStatus);

// job deletion requests
router.post('/jobs/:id/deletion-request', authenticate, authorize('EMPLOYER', 'ADMIN'), idToBody('jobId'), JobController.deleteJobRequest);
router.delete('/jobs/:id/deletion-request', authenticate, authorize('ADMIN'), idToBody('jobId'), JobController.cancelDeletionRequest);

module.exports = router;
