const SavedJobService = require("../services/savedJob.service");

const fail = (res, error, fallback) => {
    const statusCode = error.statusCode || 500;
    if (statusCode === 500) console.error(fallback, error);
    return res.status(statusCode).json({ success: false, statusCode, message: statusCode === 500 ? fallback : error.message });
};

const SavedJobController = {
    // GET /saved-jobs?page&limit&search
    async list(req, res) {
        try {
            const { data, count, page, limit } = await SavedJobService.list(req.user.id, req.query);
            return res.status(200).json({ success: true, statusCode: 200, message: "Saved jobs fetched", data, count, page, limit });
        } catch (error) {
            return fail(res, error, "Failed to fetch saved jobs");
        }
    },

    // PUT /saved-jobs/:jobId
    async save(req, res) {
        try {
            const data = await SavedJobService.save(req.user.id, req.params.jobId);
            return res.status(200).json({ success: true, statusCode: 200, message: "Job saved", data });
        } catch (error) {
            return fail(res, error, "Failed to save job");
        }
    },

    // DELETE /saved-jobs/:jobId
    async remove(req, res) {
        try {
            const data = await SavedJobService.remove(req.user.id, req.params.jobId);
            return res.status(200).json({ success: true, statusCode: 200, message: "Job removed from saved jobs", data });
        } catch (error) {
            return fail(res, error, "Failed to remove saved job");
        }
    },
};

module.exports = SavedJobController;
