// Single source of truth for the access-token secret, shared by HTTP auth,
// token issuing, impersonation and Socket.IO. No hard-coded fallback.
const getAccessSecret = () => {
    const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT secret is not configured (set JWT_ACCESS_SECRET or JWT_SECRET)");
    }
    return secret;
};

module.exports = { getAccessSecret };
