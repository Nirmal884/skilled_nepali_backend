// Admin dashboard numbers and the users export.
const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const AdminDashboardController = require('../../controllers/admin.controller');

const router = express.Router();

router.get('/get-admin-dashboard-stats', authenticate, authorize('ADMIN'), AdminDashboardController.getAdminDashboardStats)
router.get('/get-user-growth-graph-stats', authenticate, authorize('ADMIN'), AdminDashboardController.getUserGrowthGraphStats)
router.get('/get-total-applications-graph-stats', authenticate, authorize('ADMIN'), AdminDashboardController.getTotalApplicationsGraphStats)
router.get('/admin/users/export', authenticate, authorize('ADMIN'), AdminDashboardController.downloadUsersExcel);

module.exports = router;
