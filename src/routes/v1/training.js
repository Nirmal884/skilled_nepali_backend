// Training centres, courses, course enquiries and enrollments.
const express = require('express');
const { upload } = require('../../middleware/multer');
const { requireApproved } = require('../../middleware/approval.middleware');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const TrainingController = require('../../controllers/training.controller');
const CourseEnrollmentController = require('../../controllers/courseEnrollment.controller');
const { checkPostingLimit } = require('../../middleware/subscription.middleware');

const router = express.Router();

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
// Centres delete their own courses (or ask for deletion once live); admins delete any.
router.delete('/delete-course/:id', authenticate, authorize('TRAINING_CENTRE', 'ADMIN'), TrainingController.deleteCourse)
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

module.exports = router;
