// Accounts: sign-up, phone check, the admin user list, approval and impersonation.
// Profiles are in profiles.js.
const express = require('express');
const { upload } = require('../../middleware/multer');
const UserController = require('../../controllers/user.controller');
const { authenticate, optionalAuthenticate, authorize } = require('../../middleware/auth.middleware');
const ImpersonationController = require('../../controllers/impersonation.controller');

const router = express.Router();

// users routes
router.post("/create-user", upload.fields([
    { name: 'resume', maxCount: 1 },
    { name: 'companyLogo', maxCount: 1 },
    { name: 'centreLogo', maxCount: 1 }
]), UserController.createUser);
router.post("/verify-phone", authenticate, UserController.verifyPhone);
router.get("/get-all-users", authenticate, authorize('ADMIN'), UserController.getAllUsers);
router.get("/list-all-users-for-dropdown", optionalAuthenticate, UserController.listAllUsersForDropdown);
router.delete("/delete-user/:id", authenticate, authorize('ADMIN'), UserController.deleteUser);

router.put("/admin/verify-user/:id", authenticate, authorize('ADMIN'), UserController.adminVerifyUser);

// Impersonation routes
router.post('/admin/impersonate', authenticate, authorize('ADMIN'), ImpersonationController.impersonateUser);
router.post('/admin/stop-impersonation', authenticate, ImpersonationController.stopImpersonating);

module.exports = router;
