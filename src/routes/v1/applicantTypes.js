// Applicant types: the public dropdown list, and admin create, rename and delete.
const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const ApplicantTypeController = require('../../controllers/applicantType.controller');

const router = express.Router();

router.get('/get-applicant-type', ApplicantTypeController.getApplicantTypes);

router.get('/applicant-types', authenticate, authorize('ADMIN'), ApplicantTypeController.listForAdmin);
router.post('/applicant-types', authenticate, authorize('ADMIN'), ApplicantTypeController.createApplicantType);
router.patch('/applicant-types/:id', authenticate, authorize('ADMIN'), ApplicantTypeController.updateApplicantType);
router.delete('/applicant-types/:id', authenticate, authorize('ADMIN'), ApplicantTypeController.deleteApplicantType);

module.exports = router;
