const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    skipSuccessfulRequests: true,
    handler: (req, res, next, options) => {
        return res.status(options.statusCode).json({
            success: false,
            statusCode: options.statusCode,
            message: options.message.message || options.message
        });
    },
    message: {
        status: 429,
        message: "Too many login attempts from this IP, please try again after 15 minutes"
    },
    standardHeaders: true,
    legacyHeaders: false,
});

const otpSendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        statusCode: 429,
        message: "Too many OTP requests, please try again after 15 minutes"
    }
});

// Confirmation links: a few new links per IP (each account also waits 60 s between links),
// and enough verify attempts for a family sharing one connection.
const verificationEmailLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        statusCode: 429,
        message: "Too many requests for a new link, please try again after 15 minutes"
    }
});

const verifyEmailLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        statusCode: 429,
        message: "Too many attempts, please try again after 15 minutes"
    }
});

const otpVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        statusCode: 429,
        message: "Too many OTP attempts, please try again after 15 minutes"
    }
});

const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        statusCode: 429,
        message: "Too many password reset attempts, please try again after 15 minutes"
    }
});

//ai
const aiVoiceRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: true,
    message: {
        status: 429,
        message: "Too many request please try again after 15 minutes."
    }

})

const aiParseLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: true,
    message: {
        status: 429,
        message: "Too many requests please try again after 15 minutes"
    }

})

const aiRefineLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: true,
    message: {
        status: 429,
        message: "Too many AI refinement requests, please try again after 15 minutes"
    }
});

module.exports = { loginLimiter, otpSendLimiter, otpVerifyLimiter, verificationEmailLimiter, verifyEmailLimiter, passwordResetLimiter, aiVoiceRateLimiter, aiParseLimit, aiRefineLimit };