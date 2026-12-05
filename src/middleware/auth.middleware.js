const jwt = require('jsonwebtoken');
const { getAccessSecret } = require('../config/jwt');
const prisma = require('../config/db');

// Access tokens live 15 minutes and are not stored, so a deleted user's token would keep working
// until it expires. One primary-key lookup per request closes that window.
const isActiveUser = async (userId) => {
    if (!userId) return false;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
    return Boolean(user && !user.deletedAt);
};

const authenticate = async (req, res, next) => {
    const token = req.cookies.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : null);
    const secret = getAccessSecret();

    if (!token) {
        return res.status(401).json({
            success: false,
            statusCode: 401,
            code: "AUTH_REQUIRED",
            message: "Authentication required"
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, secret);
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                statusCode: 401,
                code: "TOKEN_EXPIRED",
                message: "Access token expired"
            });
        }

        console.error("JWT Verification Error:", error.message);
        return res.status(401).json({
            success: false,
            statusCode: 401,
            code: "INVALID_TOKEN",
            message: "Invalid token"
        });
    }

    try {
        if (!(await isActiveUser(decoded.id))) {
            return res.status(401).json({
                success: false,
                statusCode: 401,
                code: "ACCOUNT_DISABLED",
                message: "This account no longer exists or has been deactivated"
            });
        }
    } catch (error) {
        console.error("Auth user lookup failed:", error.message);
        return res.status(503).json({ success: false, statusCode: 503, message: "Service temporarily unavailable" });
    }

    req.user = decoded;
    next();
};

const optionalAuthenticate = async (req, res, next) => {
    const token = req.cookies.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : null);
    const secret = getAccessSecret();

    if (!token) {
        return next();
    }

    try {
        const decoded = jwt.verify(token, secret);
        // A deleted user's token is treated as no login at all.
        if (await isActiveUser(decoded.id)) req.user = decoded;
    } catch {
        // An expired or invalid token here just means "not logged in".
    }
    next();
};

const authorize = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                statusCode: 403,
                message: "Forbidden: Access denied"
            });
        }
        next();
    };
};

const blockImpersonatedSession = (req, res, next) => {
    if (req.user && req.user.isImpersonated) {
        return res.status(403).json({
            success: false,
            statusCode: 403,
            message: "Action forbidden: High-security operations are blocked during impersonation."
        });
    }
    next();
};

module.exports = { authenticate, optionalAuthenticate, authorize, blockImpersonatedSession, isActiveUser };
