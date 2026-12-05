const TrainingService = require('../services/training.service');

const TrainingController = {
    async createCourse(req, res) {
        try {
            const data = req.body;
            const files = req.files;
            const trainingCentreId = req.user?.id;

            const course = await TrainingService.createCourse(data, files, trainingCentreId);
            return res.status(201).json({
                success: true,
                statusCode: 201,
                message: "Course created successfully",
                data: course
            });
        } catch (error) {
            console.error('Error creating course:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode,
                message: error.message || 'Internal server error'
            });
        }
    },

    async getAllCourses(req, res) {
        try {
            const { page, limit, search } = req.query;
            let trainingCentreId = req.query.trainingCentreId;
            if (req.user && req.user.role === 'TRAINING_CENTRE') {
                trainingCentreId = req.user.id;
            }
            const { courses, message, count } = await TrainingService.getAllCourses(Number(page), Number(limit), search, trainingCentreId);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: courses,
                count: count
            });
        } catch (error) {
            console.error('Error fetching courses:', error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || 'Internal server error'
            });
        }
    },

    async getAllCoursesList(req, res) {
        try {
            const { page, limit, search, status, categoryName, centreName, level, isFree, sortBy } = req.query;
            const { courses, message, count } = await TrainingService.getAllCoursesList(
                Number(page),
                Number(limit),
                search,
                status,
                { categoryName, centreName, level, isFree, sortBy }
            );
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: courses,
                count: count
            });
        } catch (error) {
            console.error('Error fetching courses:', error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || 'Internal server error'
            });
        }
    },

    async editSelectedCourse(req, res) {
        try {
            const { id } = req.params;
            const data = req.body;
            const files = req.files;
            const course = await TrainingService.editSelectedCourse(id, data, files, req.user);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: "Course updated successfully",
                data: course
            });
        } catch (error) {
            console.error('Error editing course:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode,
                message: error.message || 'Internal server error'
            });
        }
    },

    async deleteCourse(req, res) {
        try {
            const { id } = req.params;
            const user = req.user;
            const { course, message } = await TrainingService.deleteCourse(id, user);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: course
            });
        } catch (error) {
            console.error('Error deleting course:', error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || 'Internal server error'
            });
        }
    },

    async adminApproveCourse(req, res) {
        try {
            const { id } = req.params;
            const { status } = req.body;
            const course = await TrainingService.adminApproveCourse(id, status);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: `Course status updated to ${status || 'ACTIVE'} successfully`,
                data: course
            });
        } catch (error) {
            console.error('Error approving/denying course:', error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || 'Internal server error'
            });
        }
    },

    async getSingleCourseDetails(req, res) {
        try {
            const { id } = req.params;
            const course = await TrainingService.getSingleCourseDetail(id);
            if (!course) {
                return res.status(404).json({
                    success: false,
                    statusCode: 404,
                    message: "Course not found",
                    data: null
                });
            }
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: "Course details fetched successfully",
                data: course
            });
        } catch (error) {
            console.error('Error fetching course details:', error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || 'Internal server error'
            });
        }
    },

    async getCoursesDropdown(req, res) {
        try {
            const { search } = req.query;
            let trainingCentreId = undefined;
            if (req.user && req.user.role === 'TRAINING_CENTRE') {
                trainingCentreId = req.user.id;
            }
            const courses = await TrainingService.getCoursesDropdown(search, trainingCentreId);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: "Courses dropdown list fetched successfully",
                data: courses
            });
        } catch (error) {
            console.error('Error fetching courses dropdown list:', error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || 'Internal server error'
            });
        }
    },

    async listDeleteRequestedCourses(req, res) {
        try {
            const { page, limit } = req.query;
            const { courses, totalCourses, message } = await TrainingService.listDeleteRequestedCourses(Number(page), Number(limit));
            return res.status(200).json({
                success: true,
                statusCode: 200,
                data: courses,
                count: totalCourses,
                message: message
            });
        } catch (error) {
            console.error("Error fetching delete-requested courses:", error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || "Internal server error"
            });
        }
    },

    async getAllTrainingCentres(req, res) {
        try {
            const { page, limit, search, district, province, centreType } = req.query;
            const result = await TrainingService.getAllTrainingCentres(
                page ? Number(page) : 1,
                limit ? Number(limit) : 12,
                search || '',
                { district, province, centreType }
            );

            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: result.message,
                data: {
                    trainingCentres: result.trainingCentres,
                    totalCount: result.totalCount,
                    totalPages: result.totalPages,
                    currentPage: result.currentPage,
                    limit: result.limit
                }
            });
        } catch (error) {
            console.error("Error fetching training centres:", error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || "Internal server error"
            });
        }
    },

    async getTrainingCentreDetails(req, res) {
        try {
            const { id } = req.params;
            const { centre, message } = await TrainingService.getTrainingCentreDetails(id);

            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: centre
            });
        } catch (error) {
            console.error("Error fetching training centre details:", error);
            const status = error.message === "Training centre not found" ? 404 : 500;
            return res.status(status).json({
                success: false,
                statusCode: status,
                message: error.message || "Internal server error"
            });
        }
    },

    async courseEnquiry(req, res) {
        try {
            const { courseId, name, email, phone } = req.body;
            if (!courseId || !name || !email) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Fill the required fields and proceed"
                })
            }
            const result = await TrainingService.courseEnquiry({ courseId, name, email, phone })
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: result.message,
                data: result.data
            })
        } catch (error) {
            console.error(error)
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: "Internal server error",
                data: null
            })
        }
    },

    async getCourseEnquiries(req, res) {
        try {
            const userId = req.user.id;
            const { courseEnquiries, message } = await TrainingService.getCourseEnquiries(userId);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: courseEnquiries
            });
        } catch (error) {
            console.error("Error fetching course enquiries:", error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || "Internal server error"
            });
        }
    },

    async updateCourseEnquiryStatus(req, res) {
        try {
            const { status } = req.body;
            const { id } = req.params;
            const { courseEnquiry, message } = await TrainingService.updateCourseEnquiryStatus(id, status);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: courseEnquiry
            });
        } catch (error) {
            console.error("Error updating course enquiry status:", error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || "Internal server error"
            });
        }
    },

    async getTrainingCentreDashboardData(req, res) {
        try {
            const userId = req.user.id;
            const { totalCourse, enrolledStudents, newEnquiriesCount, enquiryList, activeCoursesList } = await TrainingService.getTrainingCentreDashboardData(userId);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: "Training centre dashboard data fetched successfully",
                data: {
                    totalCourse,
                    enrolledStudents,
                    newEnquiriesCount,
                    enquiryList,
                    activeCoursesList
                }
            });
        } catch (error) {
            console.error("Error fetching training centre dashboard data:", error);
            return res.status(500).json({
                success: false,
                statusCode: 500,
                message: error.message || "Internal server error"
            });
        }
    }
}

module.exports = TrainingController;