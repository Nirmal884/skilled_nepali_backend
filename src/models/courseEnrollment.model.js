const prisma = require("../config/db");

// Only these user fields may leave the server with an enrollment (never password/otp).
const SAFE_USER_SELECT = {
    id: true,
    fullName: true,
    email: true,
    phone: true,
    profilePicture: true
};

const CourseEnrollmentModel = {
    async createEnrollment(data) {
        return await prisma.courseEnrollment.create({
            data
        });
    },

    async getEnrollmentById(id) {
        return await prisma.courseEnrollment.findUnique({
            where: { id },
            include: {
                course: true,
                user: { select: SAFE_USER_SELECT }
            }
        });
    },

    async getEnrollmentsByUserId(userId, search) {

        const whereClause = {
            userId: userId
        }
        if (search) {
            whereClause.OR = [{
                course: { courseName: { contains: search } }
            }]
        }

        return await prisma.courseEnrollment.findMany({
            where: whereClause,
            include: {
                course: {
                    include: {
                        trainingCentre: {
                            select: {
                                centreName: true,
                                fullName: true,
                                isVerified: true
                            }
                        }
                    }
                }
            }
        });
    },

    async getEnrollmentsByCourseId(courseId) {
        return await prisma.courseEnrollment.findMany({
            where: { courseId },
            include: {
                user: { select: SAFE_USER_SELECT }
            }
        });
    },

    async updateEnrollmentStatus(id, status) {
        return await prisma.courseEnrollment.update({
            where: { id },
            data: { status }
        });
    }
};

module.exports = CourseEnrollmentModel;
