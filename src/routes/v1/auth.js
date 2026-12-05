// Sign in, sign out, tokens and password reset.
const express = require('express');
const UserController = require('../../controllers/user.controller');
const { loginLimiter, otpSendLimiter, otpVerifyLimiter, passwordResetLimiter } = require('../../middleware/ratelimiter');

const router = express.Router();

//auth
router.post("/login", loginLimiter, UserController.login);
router.post("/logout", UserController.logout);
router.post("/refresh-token", UserController.refreshToken);
router.post("/send-otp-for-password-change", otpSendLimiter, UserController.sendOtpForPasswordChange);
router.post("/verify-otp-for-password-change", otpVerifyLimiter, UserController.verifyOtpForPasswordChange);
router.post("/change-password", passwordResetLimiter, UserController.changePassword);

module.exports = router;
