// Profiles, the signed-in user (/me) and any user by id (/users/:userId).
const express = require('express');
const { authenticate } = require('../../middleware/auth.middleware');
const UserController = require('../../controllers/user.controller');
const { upload } = require('../../middleware/multer');

const router = express.Router();

// One set of routes, served twice:
//   /users/:userId/...  a given user (that user or an admin; see selfOrAdmin)
//   /me/...             the signed-in user
// The user controllers read ids from fixed places, so adapters put them there:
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
profile.get('/profile', userAsId, UserController.getUserProfile);
profile.patch('/profile', selfOrAdmin, userAsId, UserController.updateProfile);

const items = [
    ['experiences', UserController.createOrUpdateExperience, UserController.deleteExperience],
    ['educations', UserController.createOrUpdateEducation, UserController.deleteEducation],
    ['certifications', UserController.createOrUpdateCertification, UserController.deleteCertification],
];
for (const [name, save, remove] of items) {
    profile.post(`/${name}`, selfOrAdmin, userAsId, forCreate, save);
    profile.patch(`/${name}/:itemId`, selfOrAdmin, userAsId, forUpdate, save);
    profile.delete(`/${name}/:itemId`, selfOrAdmin, itemAsId, remove);
}

profile.put('/logo', selfOnly, upload.fields([
    { name: 'companyLogo', maxCount: 1 },
    { name: 'centreLogo', maxCount: 1 },
    { name: 'profilePicture', maxCount: 1 }
]), UserController.updateLogo);
profile.put('/resume', selfOnly, upload.fields([{ name: 'resume', maxCount: 1 }]), UserController.updateResume);
profile.delete('/resume', selfOnly, UserController.clearResume);
profile.post('/business-document', selfOnly, upload.fields([{ name: 'businessDocument', maxCount: 1 }]), UserController.uploadBusinessDocument);

router.get('/me', authenticate, UserController.getMe);
router.use('/me', profile);
router.use('/users/:userId', profile);

module.exports = router;
