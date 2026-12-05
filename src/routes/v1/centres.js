// Medical and orientation centres.
const express = require('express');
const { upload } = require('../../middleware/multer');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const MedicalCentreController = require('../../controllers/medicalCentre.controller');
const OrientationCentreController = require('../../controllers/orientationCentre.controller');

const router = express.Router();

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

module.exports = router;
