// Email confirmation for jobseeker accounts.
//
// At sign-up the jobseeker gets a link with a random token. Opening it on the web site
// (/verify-email?token=...) calls POST /api/v1/verify-email, which marks the email confirmed.
// Until then the jobseeker cannot sign in. Only the SHA-256 hash of the token is stored,
// so a database leak does not expose working links.
const crypto = require("crypto");
const prisma = require("../config/db");
const { urls } = require("../emails/layout");
const { sendEmailVerification, sendAccountCreationConfirmationEmail } = require("./emailSend.service");

const TOKEN_TTL_HOURS = 24;
// A new link is not sent more often than this per account, whatever the IP.
const RESEND_COOLDOWN_SECONDS = 60;

// Roles that must confirm their email before signing in.
const ROLES_NEEDING_EMAIL_VERIFICATION = ["JOBSEEKER"];
const needsEmailVerification = (user) =>
    Boolean(user) && ROLES_NEEDING_EMAIL_VERIFICATION.includes(user.role) && !user.emailVerifiedAt;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const httpError = (statusCode, message, code) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    if (code) error.code = code;
    return error;
};

// Make a new link (replacing any earlier one) and email it. Throws if the email fails.
async function issueAndSend(user) {
    const token = crypto.randomBytes(32).toString("base64url");
    const now = new Date();
    await prisma.user.update({
        where: { id: user.id },
        data: {
            emailVerificationTokenHash: hashToken(token),
            emailVerificationExpiry: new Date(now.getTime() + TOKEN_TTL_HOURS * 3600 * 1000),
            emailVerificationSentAt: now,
        },
    });
    const link = `${urls().site}/verify-email?token=${encodeURIComponent(token)}`;
    await sendEmailVerification(user.email, { fullName: user.fullName, link, expiresInHours: TOKEN_TTL_HOURS });
}

// Called right after sign-up. A failed email does not fail the sign-up:
// the jobseeker can ask for a new link from the sign-in page.
async function sendForNewUser(user) {
    try {
        await issueAndSend(user);
        return true;
    } catch (error) {
        console.error("Verification email could not be sent at sign-up:", error.message);
        return false;
    }
}

async function verify(token) {
    const invalid = () => httpError(400, "This link is invalid or has expired. Request a new one.", "INVALID_OR_EXPIRED_TOKEN");
    if (typeof token !== "string" || token.length < 20 || token.length > 200) throw invalid();

    const user = await prisma.user.findUnique({ where: { emailVerificationTokenHash: hashToken(token) } });
    if (!user || user.deletedAt || !user.emailVerificationExpiry || user.emailVerificationExpiry < new Date()) {
        throw invalid();
    }

    // Conditional on the same token, so two clicks at once confirm (and welcome) only once.
    const { count } = await prisma.user.updateMany({
        where: { id: user.id, emailVerificationTokenHash: user.emailVerificationTokenHash },
        data: {
            emailVerifiedAt: user.emailVerifiedAt || new Date(),
            emailVerificationTokenHash: null,
            emailVerificationExpiry: null,
        },
    });
    if (count === 1 && !user.emailVerifiedAt) {
        await sendAccountCreationConfirmationEmail(user.fullName, user.email, user.role);
    }
    return { email: user.email };
}

// Always answers the same way, so it cannot be used to find out which emails have accounts.
async function resend(email) {
    const clean = typeof email === "string" ? email.trim() : "";
    if (!clean) throw httpError(400, "Email is required");

    const user = await prisma.user.findFirst({ where: { email: clean, deletedAt: null } });
    if (needsEmailVerification(user)) {
        const sentAt = user.emailVerificationSentAt?.getTime() || 0;
        if (Date.now() - sentAt >= RESEND_COOLDOWN_SECONDS * 1000) {
            try {
                await issueAndSend(user);
            } catch (error) {
                // Same answer as success: an error here would reveal that the account exists.
                console.error("Verification email could not be resent:", error.message);
            }
        }
    }
    return { message: "If that account still needs confirming, we've sent a new link. Check your inbox and spam folder." };
}

module.exports = {
    TOKEN_TTL_HOURS, RESEND_COOLDOWN_SECONDS,
    needsEmailVerification, hashToken, sendForNewUser, verify, resend,
};
