// API v2: resource-style routes, added a few at a time.
//
// Rules for v2:
//   - Nouns in the path, plural (/job-applications, /me/experiences), ids in the path.
//   - The HTTP method says what happens: GET reads, POST creates, PATCH changes, DELETE removes.
//   - Same controllers and the same guards as the v1 route it replaces.
//     The v1 route stays, marked with `deprecated(...)` in publicRoutes.js, until clients have moved.
//
// When you move an endpoint here: copy the v1 guards exactly, add `deprecated('/api/v2/...')`
// to the v1 route, and switch the CMS/web callers.
const express = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const { requireApproved } = require('../middleware/approval.middleware');
const { checkSubscriptionFeature } = require('../middleware/subscription.middleware');
const UserController = require('../controllers/user.controller');
const JobController = require('../controllers/job.controller');
const SkillsController = require('../controllers/skills.controller');
const AdminDashboardController = require('../controllers/admin.controller');

const router = express.Router();

// The v1 controllers read some ids from the body. Copy the path id there so they work unchanged.
const idToBody = (field) => (req, res, next) => {
    req.body = { ...(req.body || {}), [field]: req.params.id };
    next();
};

// --- Job applications (v1: list-applied-jobs, download-applied-jobs-excel, update-job-status)
router.get('/job-applications', authenticate, requireApproved, JobController.listJobApplications);
router.get('/job-applications/export', authenticate, requireApproved, checkSubscriptionFeature('hasExcelDownloads'), JobController.downloadAppliedJobsExcel);
router.patch('/job-applications/:id/status', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), idToBody('applicationId'), JobController.updateJobApplicationStatus);

// --- Job deletion requests (v1: delete-job-request, cancel-job-deletion-request)
router.post('/jobs/:id/deletion-request', authenticate, authorize('EMPLOYER', 'ADMIN'), idToBody('jobId'), JobController.deleteJobRequest);
router.delete('/jobs/:id/deletion-request', authenticate, authorize('ADMIN'), idToBody('jobId'), JobController.cancelDeletionRequest);

// --- The signed-in user's own profile items (v1: POST delete-experience/:id, ...)
router.delete('/me/experiences/:id', authenticate, UserController.deleteExperience);
router.delete('/me/educations/:id', authenticate, UserController.deleteEducation);
router.delete('/me/certifications/:id', authenticate, UserController.deleteCertification);
router.delete('/me/resume', authenticate, UserController.clearResume);

// --- Admin (v1: POST delete-skill/:id, download-all-users-excel)
router.delete('/skills/:id', authenticate, authorize('ADMIN'), SkillsController.deleteSkill);
router.get('/admin/users/export', authenticate, authorize('ADMIN'), AdminDashboardController.downloadUsersExcel);

module.exports = router;
