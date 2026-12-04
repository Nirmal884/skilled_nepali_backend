const prisma = require('../config/db');

// Roles that must be approved by an admin before they can publish or reach candidate/student data.
// Jobseekers are approved at sign-up; admins are never gated.
const ROLES_NEEDING_APPROVAL = ['EMPLOYER', 'TRAINING_CENTRE'];

/**
 * Blocks unapproved employers and training centres. Use after `authenticate`.
 *
 * Login stays open for them on purpose: they must sign in to upload the business document
 * that gets them approved. The check reads the database, not the token, so an admin
 * revoking approval takes effect on the next request.
 */
const requireApproved = async (req, res, next) => {
    const user = req.user;
    if (!user || !ROLES_NEEDING_APPROVAL.includes(user.role)) return next();

    // An admin impersonating the account may act for it, as the CMS already allows.
    if (user.isImpersonated) return next();

    try {
        const record = await prisma.user.findUnique({
            where: { id: user.id },
            select: { isAdminApproved: true }
        });
        if (record?.isAdminApproved) return next();

        return res.status(403).json({
            success: false,
            statusCode: 403,
            code: 'ACCOUNT_NOT_APPROVED',
            message: 'Your account must be approved by the admin before you can use this feature.'
        });
    } catch (error) {
        console.error('Approval check failed:', error.message);
        return res.status(503).json({ success: false, statusCode: 503, message: 'Service temporarily unavailable' });
    }
};

module.exports = { requireApproved };
