const express = require('express');
const JobCategoryController = require('../controllers/jobCategory.controller');
const ApplicantTypeController = require('../controllers/applicantType.controller');
const { upload, audioUpload } = require('../middleware/multer');
const UserController = require('../controllers/user.controller');
const { requireApproved } = require('../middleware/approval.middleware');
const { deprecated } = require('../middleware/deprecation.middleware');
const { loginLimiter, otpSendLimiter, otpVerifyLimiter, passwordResetLimiter, aiVoiceRateLimiter, aiParseLimit, aiRefineLimit } = require('../middleware/ratelimiter');
const { authenticate, optionalAuthenticate, authorize, blockImpersonatedSession } = require('../middleware/auth.middleware');
const ImpersonationController = require('../controllers/impersonation.controller');
const JobController = require('../controllers/job.controller');
const AdminDashboardController = require('../controllers/admin.controller');
const SkillsController = require('../controllers/skills.controller');
const TestimonialsController = require('../controllers/testimonials.controller');
const NewsLetterController = require('../controllers/newsletter.controller');
const SubscriptionController = require('../controllers/subscription.controller');
const PlanController = require('../controllers/plan.controller');
const TrainingController = require('../controllers/training.controller');
const CourseEnrollmentController = require('../controllers/courseEnrollment.controller');
const AIController = require('../controllers/ai.controller');
const ProfileRequestController = require('../controllers/profileRequest.controller');
const ChatController = require('../controllers/chat.controller');
const MedicalCentreController = require('../controllers/medicalCentre.controller');
const OrientationCentreController = require('../controllers/orientationCentre.controller');
const TicketController = require('../controllers/ticket.controller');
const { checkSubscriptionFeature, checkPostingLimit } = require('../middleware/subscription.middleware');
const router = express.Router();

//auth
router.post("/login", loginLimiter, UserController.login);
router.post("/logout", UserController.logout);
router.post("/refresh-token", UserController.refreshToken);
router.post("/send-otp-for-password-change", otpSendLimiter, UserController.sendOtpForPasswordChange);
router.post("/verify-otp-for-password-change", otpVerifyLimiter, UserController.verifyOtpForPasswordChange);
router.post("/change-password", passwordResetLimiter, UserController.changePassword);
router.get("/me", deprecated('/api/v2/me'), authenticate, UserController.getMe);

// users routes
router.post("/create-user", upload.fields([
    { name: 'resume', maxCount: 1 },
    { name: 'companyLogo', maxCount: 1 },
    { name: 'centreLogo', maxCount: 1 }
]), UserController.createUser);
router.post("/verify-phone", authenticate, UserController.verifyPhone);
router.post("/update-logo", deprecated('/api/v2/me/logo (PUT)'), authenticate, upload.fields([
    { name: 'companyLogo', maxCount: 1 },
    { name: 'centreLogo', maxCount: 1 },
    { name: 'profilePicture', maxCount: 1 }
]), UserController.updateLogo);
router.post("/update-resume", deprecated('/api/v2/me/resume (PUT)'), authenticate, upload.fields([
    { name: 'resume', maxCount: 1 }
]), UserController.updateResume);
router.get("/get-all-users", authenticate, authorize('ADMIN'), UserController.getAllUsers);
router.get("/list-all-users-for-dropdown", optionalAuthenticate, UserController.listAllUsersForDropdown);
router.delete("/delete-user/:id", authenticate, authorize('ADMIN'), UserController.deleteUser);
router.get("/get-user-profile/:id", deprecated('/api/v2/users/:id/profile'), authenticate, UserController.getUserProfile);
router.put("/update-profile/:id", deprecated('/api/v2/users/:id/profile (PATCH)'), authenticate, UserController.updateProfile);
router.post("/create-or-update-experience/:id", deprecated('/api/v2/users/:id/experiences (POST, or PATCH /:itemId)'), authenticate, UserController.createOrUpdateExperience);
router.post("/delete-experience/:id", deprecated('/api/v2/me/experiences/:id (DELETE)'), authenticate, UserController.deleteExperience);
router.post("/create-or-update-education/:id", deprecated('/api/v2/users/:id/educations (POST, or PATCH /:itemId)'), authenticate, UserController.createOrUpdateEducation);
router.post("/delete-education/:id", deprecated('/api/v2/me/educations/:id (DELETE)'), authenticate, UserController.deleteEducation);
router.post("/create-or-update-certification/:id", deprecated('/api/v2/users/:id/certifications (POST, or PATCH /:itemId)'), authenticate, UserController.createOrUpdateCertification);
router.post("/delete-certification/:id", deprecated('/api/v2/me/certifications/:id (DELETE)'), authenticate, UserController.deleteCertification);
router.post("/clear-resume", deprecated('/api/v2/me/resume (DELETE)'), authenticate, UserController.clearResume);

// skills section
router.post("/create-skills", authenticate, SkillsController.createSkills);
router.post("/delete-skill/:id", deprecated('/api/v2/skills/:id (DELETE)'), authenticate, authorize('ADMIN'), SkillsController.deleteSkill);
router.get("/get-all-skills", authenticate, SkillsController.getAllSkills);

// testimonials section 
router.post("/create-testimonial", TestimonialsController.addTestimonial);
router.get("/get-all-testimonials", authenticate, authorize('ADMIN'), TestimonialsController.getAllTestimonials);
router.get("/get-testimonials", TestimonialsController.getApprovedTestimonials);
router.post("/update-testimonial-status/:id", authenticate, authorize('ADMIN'), TestimonialsController.updateStatus);

// enquiries section 
router.post("/create-enquiry", TestimonialsController.addEnquiry);
router.get("/get-enquiries", authenticate, authorize('ADMIN'), TestimonialsController.getEnquiries);

// job category routes
router.post('/create-job-category', authenticate, authorize('ADMIN'), JobCategoryController.createJobCategory)
router.put('/update-job-category/:id', authenticate, authorize('ADMIN'), JobCategoryController.updateJobCategory);
router.delete('/delete-job-category/:id', authenticate, authorize('ADMIN'), JobCategoryController.deleteJobCategory);
router.get('/get-job-categories', JobCategoryController.getAllJobCategories);
router.get('/get-countries', JobCategoryController.getCountries);

// applicant type routes 
router.get('/get-applicant-type', ApplicantTypeController.getApplicantTypes)

// job routes
router.post('/create-job', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), checkPostingLimit('job'), JobController.createJob)
router.get('/get-all-jobs', authenticate, authorize('EMPLOYER', 'ADMIN'), JobController.listAllJobs)
router.get('/get-job-for-dashboard', authenticate, authorize('EMPLOYER', 'ADMIN'), JobController.listJobForDashboard)
router.get('/get-job/:id', authenticate, authorize('EMPLOYER', 'ADMIN'), JobController.getJobById)
router.post('/admin-approve-job', authenticate, authorize('ADMIN'), JobController.adminApproveJob)
router.post('/delete-job-request', deprecated('/api/v2/jobs/:id/deletion-request (POST)'), authenticate, authorize('EMPLOYER', 'ADMIN'), JobController.deleteJobRequest)
router.get('/list-delete-requested-jobs', authenticate, authorize('ADMIN'), JobController.listDeleteRequestedJobs)
router.post('/approve-job-deletion', authenticate, authorize('ADMIN'), JobController.approveDeletion)
router.post('/cancel-job-deletion-request', deprecated('/api/v2/jobs/:id/deletion-request (DELETE)'), authenticate, authorize('ADMIN'), JobController.cancelDeletionRequest)
router.get('/list-all-verified-jobs', optionalAuthenticate, JobController.listAllApprovedJobs)
router.get('/fetch-job-by-id/:jobId', optionalAuthenticate, JobController.fetchJobById)
router.post('/apply-job', authenticate, authorize('JOBSEEKER'), JobController.applyJob)
router.get('/list-applied-jobs', deprecated('/api/v2/job-applications'), authenticate, requireApproved, JobController.listJobApplications)
router.get('/download-applied-jobs-excel', deprecated('/api/v2/job-applications/export'), authenticate, requireApproved, checkSubscriptionFeature('hasExcelDownloads'), JobController.downloadAppliedJobsExcel)
router.patch('/update-job-status', deprecated('/api/v2/job-applications/:id/status (PATCH)'), authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), JobController.updateJobApplicationStatus)

// admin router
router.get('/get-admin-dashboard-stats', authenticate, authorize('ADMIN'), AdminDashboardController.getAdminDashboardStats)
router.get('/get-user-growth-graph-stats', authenticate, authorize('ADMIN'), AdminDashboardController.getUserGrowthGraphStats)
router.get('/get-total-applications-graph-stats', authenticate, authorize('ADMIN'), AdminDashboardController.getTotalApplicationsGraphStats)
router.get('/download-all-users-excel', deprecated('/api/v2/admin/users/export'), authenticate, authorize('ADMIN'), AdminDashboardController.downloadUsersExcel)

// news letter router
router.post('/subscribe', NewsLetterController.subscribe)

//subscription route
router.post('/create-subscription', authenticate, blockImpersonatedSession, SubscriptionController.createSubscription)

//verify subscription
router.post('/verify-subscription', authenticate, blockImpersonatedSession, SubscriptionController.verifySubscription)

//subscription upgrade routes
router.post('/subscription/upgrade-quote', authenticate, blockImpersonatedSession, SubscriptionController.getUpgradeQuote)
router.post('/subscription/create-upgrade-order', authenticate, blockImpersonatedSession, SubscriptionController.createUpgradeOrder)
router.post('/subscription/verify-upgrade', authenticate, blockImpersonatedSession, SubscriptionController.verifyUpgrade)

//plan routes
router.post('/create-plan', authenticate, authorize('ADMIN'), PlanController.createPlan)
router.patch('/toggle-plan-status/:id', authenticate, authorize('ADMIN'), PlanController.togglePlanStatus)
router.get('/get-plans', PlanController.getPlans)
router.get('/get-user-subscriptions',authenticate,authorize('ADMIN'),PlanController.getAllSubscriptionList)

//course&training
router.get('/get-training-centre-dashboard-data', authenticate, TrainingController.getTrainingCentreDashboardData)
router.post('/create-course', authenticate, requireApproved, authorize('TRAINING_CENTRE'), checkPostingLimit('course'), upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'videoUrl', maxCount: 1 }
]), TrainingController.createCourse)
router.get('/get-courses', authenticate, TrainingController.getAllCourses)
router.get('/get-courses-dropdown', authenticate, TrainingController.getCoursesDropdown)
router.get('/get-all-course-list', TrainingController.getAllCoursesList)
router.put('/edit-selected-course/:id', authenticate, requireApproved, upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'videoUrl', maxCount: 1 }
]), TrainingController.editSelectedCourse)
router.get('/get-single-course/:id', TrainingController.getSingleCourseDetails)
router.delete('/delete-course/:id', authenticate, TrainingController.deleteCourse)
router.put('/admin-approve-course/:id', authenticate, authorize('ADMIN'), TrainingController.adminApproveCourse)
router.get('/list-delete-requested-courses', authenticate, authorize('ADMIN'), TrainingController.listDeleteRequestedCourses)
router.get('/get-all-training-centres', TrainingController.getAllTrainingCentres)
router.get('/get-training-centre-details/:id', TrainingController.getTrainingCentreDetails)

// course enrollment routes
router.post('/enroll-course', authenticate, authorize('JOBSEEKER'), CourseEnrollmentController.enrollInCourse)
router.post('/course-enquiry', TrainingController.courseEnquiry)
router.get('/get-course-enquiries', authenticate, requireApproved, authorize('TRAINING_CENTRE'), TrainingController.getCourseEnquiries)
router.put('/update-course-enquiry-status/:id', authenticate, requireApproved, authorize('TRAINING_CENTRE'), TrainingController.updateCourseEnquiryStatus)
router.get('/user-enrollments/:userId', authenticate, CourseEnrollmentController.getUserEnrollments)
router.get('/course-enrollments/:courseId', authenticate, requireApproved, authorize('TRAINING_CENTRE', 'ADMIN'), CourseEnrollmentController.getCourseEnrollments)
router.get('/centre-enrollments', authenticate, requireApproved, authorize('TRAINING_CENTRE'), CourseEnrollmentController.getCentreEnrollments)
router.get('/admin-course-enrollments', authenticate, authorize('ADMIN'), CourseEnrollmentController.getAdminCourseEnrollments)
router.put('/enrollment-status/:id', authenticate, requireApproved, CourseEnrollmentController.updateEnrollmentStatus)
router.post('/manual-enroll-course', authenticate, requireApproved, authorize('TRAINING_CENTRE'), CourseEnrollmentController.manualEnrollInCourse)

// chatbot route
router.post('/chat', AIController.handleChat);


router.post('/voice-to-text', audioUpload.single('audio'), aiVoiceRateLimiter, AIController.voiceToText);
router.post('/parse-resume-json', authenticate, aiParseLimit, authorize('JOBSEEKER'), AIController.parseResumeJson);
router.post('/refine-job-description', authenticate, requireApproved, aiRefineLimit, authorize('EMPLOYER', 'ADMIN'), AIController.refineJobDescription);

router.post("/upload-business-document", deprecated('/api/v2/me/business-document (POST)'), authenticate, upload.fields([{ name: 'businessDocument', maxCount: 1 }]), UserController.uploadBusinessDocument);
router.put("/admin/verify-user/:id", authenticate, authorize('ADMIN'), UserController.adminVerifyUser);

// Impersonation routes
router.post('/admin/impersonate', authenticate, authorize('ADMIN'), ImpersonationController.impersonateUser);
router.post('/admin/stop-impersonation', authenticate, ImpersonationController.stopImpersonating);

// Profile Request routes
router.post('/profile-requests', authenticate, requireApproved, authorize('EMPLOYER'), ProfileRequestController.createProfileRequest);
router.get('/profile-requests/employer', authenticate, authorize('EMPLOYER'), ProfileRequestController.getEmployerProfileRequests);
router.get('/profile-requests/admin', authenticate, authorize('ADMIN'), ProfileRequestController.getAdminProfileRequests);
router.put('/profile-requests/:id/status', authenticate, authorize('ADMIN'), ProfileRequestController.updateProfileRequestStatus);
router.get('/profile-requests/:id/candidates', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), ProfileRequestController.getApprovedRequestCandidates);
router.get('/profile-requests/:id/candidates/download', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), checkSubscriptionFeature('hasExcelDownloads'), ProfileRequestController.downloadApprovedRequestCandidatesExcel);

// Chat routes
router.post('/chat/room', authenticate, requireApproved, checkSubscriptionFeature('hasDirectChat'), ChatController.getOrCreateRoom);
router.get('/chat/rooms', authenticate, ChatController.getUserRooms);
router.get('/chat/rooms/:roomId/messages', authenticate, ChatController.getRoomMessages);

// Medical Centre routes (Public)
router.get('/medical-centres', MedicalCentreController.getMedicalCentresPublic);
router.get('/medical-centres/:id', MedicalCentreController.getMedicalCentreById);

// Medical Centre routes (Admin only)
router.post('/admin/medical-centres', authenticate, authorize('ADMIN'), upload.fields([{ name: 'logo', maxCount: 1 }]), MedicalCentreController.createMedicalCentre);
router.get('/admin/medical-centres', authenticate, authorize('ADMIN'), MedicalCentreController.getAllMedicalCentresAdmin);
router.get('/admin/medical-centres/:id', authenticate, authorize('ADMIN'), MedicalCentreController.getMedicalCentreById);
router.put('/admin/medical-centres/:id', authenticate, authorize('ADMIN'), upload.fields([{ name: 'logo', maxCount: 1 }]), MedicalCentreController.updateMedicalCentre);
router.delete('/admin/medical-centres/:id', authenticate, authorize('ADMIN'), MedicalCentreController.deleteMedicalCentre);

// Orientation Centre routes (Public)
router.get('/orientation-centres', OrientationCentreController.getOrientationCentresPublic);
router.get('/orientation-centres/:id', OrientationCentreController.getOrientationCentreById);

// Orientation Centre routes (Admin only)
router.post('/admin/orientation-centres', authenticate, authorize('ADMIN'), upload.fields([{ name: 'logo', maxCount: 1 }]), OrientationCentreController.createOrientationCentre);
router.get('/admin/orientation-centres', authenticate, authorize('ADMIN'), OrientationCentreController.getAllOrientationCentresAdmin);
router.get('/admin/orientation-centres/:id', authenticate, authorize('ADMIN'), OrientationCentreController.getOrientationCentreById);
router.put('/admin/orientation-centres/:id', authenticate, authorize('ADMIN'), upload.fields([{ name: 'logo', maxCount: 1 }]), OrientationCentreController.updateOrientationCentre);
router.delete('/admin/orientation-centres/:id', authenticate, authorize('ADMIN'), OrientationCentreController.deleteOrientationCentre);

// Ticketing System routes
router.get('/tickets/categories', TicketController.getCategories);
router.get('/tickets/stats', authenticate, authorize('ADMIN'), TicketController.getTicketStats);
router.post('/tickets', authenticate, TicketController.createTicket);
router.get('/tickets', authenticate, TicketController.listTickets);
router.get('/tickets/:id', authenticate, TicketController.getTicketDetails);
router.patch('/tickets/:id', authenticate, TicketController.updateTicket);
router.post('/tickets/:id/messages', authenticate, TicketController.addMessage);

module.exports = router;