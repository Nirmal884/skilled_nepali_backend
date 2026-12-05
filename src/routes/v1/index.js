// All API routes, served at /api/v1. Each file covers one area; they share one router,
// so a path must not be defined in two files.
//
// Older routes are named after actions ("/create-job", "/get-plans"). New routes use
// resource names: plural nouns, ids in the path, and the HTTP method says what happens
// (GET reads, POST creates, PATCH changes, DELETE removes). Rename old routes in place
// and update the CMS and web in the same release.
const express = require('express');

const router = express.Router();

router.use(require('./auth'));
router.use(require('./users'));
router.use(require('./profiles'));
router.use(require('./skills'));
router.use(require('./content'));
router.use(require('./jobs'));
router.use(require('./savedJobs'));
router.use(require('./applicantTypes'));
router.use(require('./profileRequests'));
router.use(require('./admin'));
router.use(require('./billing'));
router.use(require('./training'));
router.use(require('./ai'));
router.use(require('./chat'));
router.use(require('./centres'));
router.use(require('./tickets'));
router.use(require('./notifications'));

module.exports = router;
