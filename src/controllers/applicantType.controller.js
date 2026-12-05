const ApplicantTypeService = require("../services/applicantType.service");

const sendError = (res, error) => {
    const statusCode = error.statusCode || 500;
    if (statusCode === 500) console.error("Applicant type error:", error);
    return res.status(statusCode).json({
        success: false,
        statusCode,
        message: statusCode === 500 ? "Internal server error" : error.message,
    });
};

const ApplicantTypeController = {
    // Public: registration and profile dropdowns.
    async getApplicantTypes(req, res) {
        try {
            const { page, limit, search } = req.query;
            const { applicantType, message, count } = await ApplicantTypeService.getApplicantTypes(page, limit, search);
            res.status(200).json({ success: true, message, statusCode: 200, data: applicantType, count });
        } catch (error) {
            return sendError(res, error);
        }
    },

    // Admin only (see routes/v1/applicantTypes.js).
    async listForAdmin(req, res) {
        try {
            const { page, limit, search } = req.query;
            const { applicantTypes, count, message } = await ApplicantTypeService.listForAdmin(page, limit, search);
            res.status(200).json({ success: true, statusCode: 200, message, data: applicantTypes, count });
        } catch (error) {
            return sendError(res, error);
        }
    },

    async createApplicantType(req, res) {
        try {
            const { applicantType, message } = await ApplicantTypeService.createApplicantType(req.body);
            res.status(201).json({ success: true, statusCode: 201, message, data: applicantType });
        } catch (error) {
            return sendError(res, error);
        }
    },

    async updateApplicantType(req, res) {
        try {
            const { applicantType, message } = await ApplicantTypeService.updateApplicantType(req.params.id, req.body);
            res.status(200).json({ success: true, statusCode: 200, message, data: applicantType });
        } catch (error) {
            return sendError(res, error);
        }
    },

    async deleteApplicantType(req, res) {
        try {
            const { applicantType, message } = await ApplicantTypeService.deleteApplicantType(req.params.id);
            res.status(200).json({ success: true, statusCode: 200, message, data: applicantType });
        } catch (error) {
            return sendError(res, error);
        }
    },
}

module.exports = ApplicantTypeController;
