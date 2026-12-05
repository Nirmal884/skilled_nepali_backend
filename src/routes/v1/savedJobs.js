// Jobs a jobseeker saved on the web site. Listed in the CMS under "Saved Jobs".
const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const SavedJobController = require('../../controllers/savedJob.controller');

const router = express.Router();

router.get('/saved-jobs', authenticate, authorize('JOBSEEKER'), SavedJobController.list);
router.put('/saved-jobs/:jobId', authenticate, authorize('JOBSEEKER'), SavedJobController.save);
router.delete('/saved-jobs/:jobId', authenticate, authorize('JOBSEEKER'), SavedJobController.remove);

module.exports = router;
