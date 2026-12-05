// Chatbot, voice-to-text and AI helpers.
const express = require('express');
const { audioUpload } = require('../../middleware/multer');
const { requireApproved } = require('../../middleware/approval.middleware');
const { aiVoiceRateLimiter, aiParseLimit, aiRefineLimit } = require('../../middleware/ratelimiter');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const AIController = require('../../controllers/ai.controller');

const router = express.Router();

// chatbot route
router.post('/chat', AIController.handleChat);

router.post('/voice-to-text', audioUpload.single('audio'), aiVoiceRateLimiter, AIController.voiceToText);
router.post('/parse-resume-json', authenticate, aiParseLimit, authorize('JOBSEEKER'), AIController.parseResumeJson);
router.post('/refine-job-description', authenticate, requireApproved, aiRefineLimit, authorize('EMPLOYER', 'ADMIN'), AIController.refineJobDescription);

module.exports = router;
