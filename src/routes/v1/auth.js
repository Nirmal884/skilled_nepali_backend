// Sign in, sign out, tokens, password reset and email confirmation.
const express = require('express');
const UserController = require('../../controllers/user.controller');
const { loginLimiter, otpSendLimiter, otpVerifyLimiter, passwordResetLimiter, verificationEmailLimiter, verifyEmailLimiter } = require('../../middleware/ratelimiter');

const router = express.Router();

//auth
router.post("/login", loginLimiter, UserController.login);
router.post("/logout", UserController.logout);
router.post("/refresh-token", UserController.refreshToken);
router.post("/send-otp-for-password-change", otpSendLimiter, UserController.sendOtpForPasswordChange);
router.post("/verify-otp-for-password-change", otpVerifyLimiter, UserController.verifyOtpForPasswordChange);
router.post("/change-password", passwordResetLimiter, UserController.changePassword);

// Email confirmation (jobseekers). The link in the email opens /verify-email on the web site.
router.post("/verify-email", verifyEmailLimiter, UserController.verifyEmail);
router.post("/resend-verification-email", verificationEmailLimiter, UserController.resendVerificationEmail);

module.exports = router;
