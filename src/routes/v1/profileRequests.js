// Employers asking the admin for candidate profiles.
const express = require('express');
const { requireApproved } = require('../../middleware/approval.middleware');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const ProfileRequestController = require('../../controllers/profileRequest.controller');
const { checkSubscriptionFeature } = require('../../middleware/subscription.middleware');

const router = express.Router();

// Profile Request routes
router.post('/profile-requests', authenticate, requireApproved, authorize('EMPLOYER'), ProfileRequestController.createProfileRequest);
router.get('/profile-requests/employer', authenticate, authorize('EMPLOYER'), ProfileRequestController.getEmployerProfileRequests);
router.get('/profile-requests/admin', authenticate, authorize('ADMIN'), ProfileRequestController.getAdminProfileRequests);
router.put('/profile-requests/:id/status', authenticate, authorize('ADMIN'), ProfileRequestController.updateProfileRequestStatus);
router.get('/profile-requests/:id/candidates', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), ProfileRequestController.getApprovedRequestCandidates);
router.get('/profile-requests/:id/candidates/download', authenticate, requireApproved, authorize('EMPLOYER', 'ADMIN'), checkSubscriptionFeature('hasExcelDownloads'), ProfileRequestController.downloadApprovedRequestCandidatesExcel);

module.exports = router;
