const ApplicantTypeModel = require("../models/applicantTypes.model")

const httpError = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// Only the name is ever taken from the request.
const cleanName = (value) => {
    const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    if (!name) throw httpError(400, "Applicant type name is required");
    if (name.length > 100) throw httpError(400, "Applicant type name must be 100 characters or fewer");
    return name;
};

const ApplicantTypeService = {
    async createApplicantType(data) {
        const name = cleanName(data?.applicantTypeName);
        const existing = await ApplicantTypeModel.findByNameIncludingDeleted(name);
        if (existing && !existing.deletedAt) {
            throw httpError(409, "Applicant type already exists");
        }
        // A deleted type with the same name is brought back instead: the name column is unique.
        const applicantType = existing
            ? await ApplicantTypeModel.restoreApplicantType(existing.id, name)
            : await ApplicantTypeModel.createApplicantType(name);
        return { applicantType, message: existing ? "Applicant type restored successfully" : "Applicant type created successfully" };
    },

    async getApplicantTypes(page, limit, search) {
        const { applicantType, count } = await ApplicantTypeModel.getApplicantTypes(Number(page), Number(limit), search);
        return { applicantType, message: "Applicant types fetched successfully", count };
    },

    async listForAdmin(page, limit, search) {
        const safePage = Math.max(1, parseInt(page, 10) || 1);
        const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
        const { applicantTypes, count } = await ApplicantTypeModel.listForAdmin(safePage, safeLimit, search?.trim());
        return { applicantTypes, count, message: "Applicant types fetched successfully" };
    },

    async updateApplicantType(id, data) {
        const name = cleanName(data?.applicantTypeName);
        const current = await ApplicantTypeModel.findActiveById(id);
        if (!current) throw httpError(404, "Applicant type not found");

        const clash = await ApplicantTypeModel.findByNameIncludingDeleted(name);
        if (clash && clash.id !== id) {
            throw httpError(409, clash.deletedAt
                ? "A deleted applicant type already uses this name. Add it again to restore it."
                : "Applicant type already exists");
        }
        const applicantType = await ApplicantTypeModel.renameApplicantType(id, name);
        return { applicantType, message: "Applicant type updated successfully" };
    },

    // Soft delete: users who already have this type keep it; it no longer shows in dropdowns.
    async deleteApplicantType(id) {
        const current = await ApplicantTypeModel.findActiveById(id);
        if (!current) throw httpError(404, "Applicant type not found");
        const applicantType = await ApplicantTypeModel.deleteApplicantType(id);
        return { applicantType, message: "Applicant type deleted successfully" };
    },
}

module.exports = ApplicantTypeService;
