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
const ApplicantTypeController = require('../controllers/applicantType.controller');
const { upload } = require('../middleware/multer');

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

// --- Profiles
// One set of routes, served twice:
//   /users/:userId/...  a given user (that user or an admin; see selfOrAdmin)
//   /me/...             the signed-in user
// The v1 user controllers read ids from fixed places, so adapters put them there:
//   req.params.id = the user (profile, create/update) or the item (delete); req.body.id = the item to update.
const notFound = (res) => res.status(404).json({ success: false, statusCode: 404, message: "User not found" });

const resolveProfileUser = (req, res, next) => {
    req.profileUserId = req.params.userId || req.user.id;
    next();
};
// Only the user themself or an admin. 404 so other user ids cannot be probed.
const selfOrAdmin = (req, res, next) =>
    (req.user.role === 'ADMIN' || req.profileUserId === req.user.id) ? next() : notFound(res);
// For handlers that always act on req.user (uploads, clear resume): never on someone else, admins included.
const selfOnly = (req, res, next) => (req.profileUserId === req.user.id ? next() : notFound(res));

const withParams = (fn) => (req, res, next) => { req.params = { ...req.params, ...fn(req) }; next(); };
const userAsId = withParams((req) => ({ id: req.profileUserId }));
const itemAsId = withParams((req) => ({ id: req.params.itemId }));
const forCreate = (req, res, next) => { if (req.body) delete req.body.id; next(); };
const forUpdate = (req, res, next) => { req.body = { ...(req.body || {}), id: req.params.itemId }; next(); };

const profile = express.Router({ mergeParams: true });
profile.use(authenticate, resolveProfileUser);

// Read: the controller decides who may view (self, admin, or an employer the candidate applied to).
profile.get('/profile', userAsId, UserController.getUserProfile);                                  // v1: GET get-user-profile/:id
profile.patch('/profile', selfOrAdmin, userAsId, UserController.updateProfile);                     // v1: PUT update-profile/:id

const items = [
    ['experiences', UserController.createOrUpdateExperience, UserController.deleteExperience],      // v1: create-or-update-experience/:id, delete-experience/:id
    ['educations', UserController.createOrUpdateEducation, UserController.deleteEducation],
    ['certifications', UserController.createOrUpdateCertification, UserController.deleteCertification],
];
for (const [name, save, remove] of items) {
    profile.post(`/${name}`, selfOrAdmin, userAsId, forCreate, save);
    profile.patch(`/${name}/:itemId`, selfOrAdmin, userAsId, forUpdate, save);
    profile.delete(`/${name}/:itemId`, selfOrAdmin, itemAsId, remove);
}

profile.put('/logo', selfOnly, upload.fields([                                                      // v1: POST update-logo
    { name: 'companyLogo', maxCount: 1 },
    { name: 'centreLogo', maxCount: 1 },
    { name: 'profilePicture', maxCount: 1 }
]), UserController.updateLogo);
profile.put('/resume', selfOnly, upload.fields([{ name: 'resume', maxCount: 1 }]), UserController.updateResume); // v1: POST update-resume
profile.delete('/resume', selfOnly, UserController.clearResume);                                    // v1: POST clear-resume
profile.post('/business-document', selfOnly, upload.fields([{ name: 'businessDocument', maxCount: 1 }]), UserController.uploadBusinessDocument); // v1: POST upload-business-document

router.get('/me', authenticate, UserController.getMe);                                             // v1: GET me
router.use('/me', profile);
router.use('/users/:userId', profile);

// --- Applicant types (admin). The public dropdown list stays at v1 GET get-applicant-type.
router.get('/applicant-types', authenticate, authorize('ADMIN'), ApplicantTypeController.listForAdmin);
router.post('/applicant-types', authenticate, authorize('ADMIN'), ApplicantTypeController.createApplicantType);
router.patch('/applicant-types/:id', authenticate, authorize('ADMIN'), ApplicantTypeController.updateApplicantType);
router.delete('/applicant-types/:id', authenticate, authorize('ADMIN'), ApplicantTypeController.deleteApplicantType);

// --- Admin (v1: POST delete-skill/:id, download-all-users-excel)
router.delete('/skills/:id', authenticate, authorize('ADMIN'), SkillsController.deleteSkill);
router.get('/admin/users/export', authenticate, authorize('ADMIN'), AdminDashboardController.downloadUsersExcel);

module.exports = router;
