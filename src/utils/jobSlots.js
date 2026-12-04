// A job uses a posting slot while it is live: not deleted, not expired, and not
// rejected by an admin. Expired, rejected and deleted jobs free their slot.
// Note: adminApproveJob sets jobStatus ACTIVE even on rejection, so the
// approval status must be checked as well.
const liveJobWhere = (userId) => ({
    userId,
    deletedAt: null,
    jobStatus: { in: ["PENDING", "ACTIVE"] },
    adminApprovalStatus: { not: "REJECTED" }
});

module.exports = { liveJobWhere };
