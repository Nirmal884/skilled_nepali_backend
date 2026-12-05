const prisma = require("../config/db");
const CourseEnrollmentModel = require("../models/courseEnrollment.model");
const { holdsSeat, takeSeat, releaseSeat, httpError } = require("../utils/courseSeats");
const Notify = require("./notificationEvents");

const ENROLLMENT_STATUSES = ["PENDING", "APPROVED", "REJECTED", "CANCELLED", "COMPLETED"];

// Book a seat and create the enrollment as one unit: if either fails, neither happens.
async function createEnrollmentWithSeat(data) {
    try {
        return await prisma.$transaction(async (tx) => {
            if (!(await takeSeat(tx, data.courseId))) {
                throw httpError(400, "No seats left in this course");
            }
            return await tx.courseEnrollment.create({ data });
        });
    } catch (error) {
        // Same user enrolling twice at once: the unique (userId, courseId) index rejects the second.
        if (error?.code === "P2002") throw httpError(400, "User is already enrolled in this course");
        throw error;
    }
}

const CourseEnrollmentService = {
    async enrollInCourse(userId, courseId) {
        const user = await prisma.user.findUnique({
            where: { id: userId }
        });

        if (!user) {
            const error = new Error("User not found");
            error.statusCode = 404;
            throw error;
        }

        const course = await prisma.course.findUnique({
            where: { id: courseId }
        });

        if (!course) {
            const error = new Error("Course not found");
            error.statusCode = 404;
            throw error;
        }

        if (course.status !== "ACTIVE") {
            const error = new Error("Course is not active for enrollment");
            error.statusCode = 400;
            throw error;
        }

        const existingEnrollment = await prisma.courseEnrollment.findUnique({
            where: {
                userId_courseId: {
                    userId,
                    courseId
                }
            }
        });

        if (existingEnrollment) {
            const error = new Error("User is already enrolled in this course");
            error.statusCode = 400;
            throw error;
        }

        const enrollment = await createEnrollmentWithSeat({
            userId,
            courseId,
            fullName: user.fullName,
            email: user.email,
            phone: user.phone || "",
            courseName: course.courseName,
            status: "PENDING"
        });
        await Notify.newEnrollment(enrollment);
        return enrollment;
    },

    async getUserEnrollments(userId, search) {
        return await CourseEnrollmentModel.getEnrollmentsByUserId(userId, search);
    },

    async getCourseEnrollments(courseId, viewer) {
        const course = await prisma.course.findFirst({
            where: { id: courseId, deletedAt: null },
            select: { trainingCentreId: true }
        });
        const isAdmin = viewer?.role === 'ADMIN';
        const isOwner = course && viewer && course.trainingCentreId === viewer.id;
        // 404 (not 403) so course ownership cannot be probed.
        if (!course || (!isAdmin && !isOwner)) {
            const error = new Error("Course not found");
            error.statusCode = 404;
            throw error;
        }
        return await CourseEnrollmentModel.getEnrollmentsByCourseId(courseId);
    },

    async getCentreEnrollments(centreId, page = 1, limit = 10, search, status) {
        const whereClause = {
            course: {
                trainingCentreId: centreId
            }
        };

        if (status) {
            whereClause.status = status;
        }

        if (search) {
            whereClause.OR = [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { courseName: { contains: search, mode: 'insensitive' } }
            ];
        }

        const [enrollments, count] = await prisma.$transaction([
            prisma.courseEnrollment.findMany({
                where: whereClause,
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    course: true
                },
                orderBy: {
                    createdAt: 'desc'
                }
            }),
            prisma.courseEnrollment.count({
                where: whereClause
            })
        ]);

        return { enrollments, count };
    },

    async getAdminCourseEnrollments(page = 1, limit = 10, search, status) {
        const whereClause = {};

        if (status) {
            whereClause.status = status;
        }

        if (search) {
            whereClause.OR = [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { courseName: { contains: search, mode: 'insensitive' } }
            ];
        }

        const [enrollments, count] = await prisma.$transaction([
            prisma.courseEnrollment.findMany({
                where: whereClause,
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    course: {
                        include: {
                            trainingCentre: {
                                select: {
                                    centreName: true,
                                    fullName: true
                                }
                            }
                        }
                    }
                },
                orderBy: {
                    createdAt: 'desc'
                }
            }),
            prisma.courseEnrollment.count({
                where: whereClause
            })
        ]);

        return { enrollments, count };
    },

    // Only the centre that owns the course (or an admin) may change an enrollment.
    // Moving into REJECTED/CANCELLED frees the seat; moving back into a seat-holding status takes one.
    async updateEnrollmentStatus(id, status, viewer) {
        if (!ENROLLMENT_STATUSES.includes(status)) {
            throw httpError(400, "Invalid enrollment status");
        }
        const enrollment = await prisma.courseEnrollment.findUnique({
            where: { id },
            select: { id: true, status: true, courseId: true, course: { select: { trainingCentreId: true } } }
        });
        const isAdmin = viewer?.role === "ADMIN";
        const isOwner = viewer?.role === "TRAINING_CENTRE" && enrollment?.course?.trainingCentreId === viewer.id;
        // 404 (not 403) so enrollment ids cannot be probed.
        if (!enrollment || (!isAdmin && !isOwner)) {
            throw httpError(404, "Enrollment not found");
        }
        if (enrollment.status === status) {
            return await prisma.courseEnrollment.findUnique({ where: { id } });
        }

        const updated = await prisma.$transaction(async (tx) => {
            // Conditional on the old status, so two clicks at once cannot free or take a seat twice.
            const { count } = await tx.courseEnrollment.updateMany({
                where: { id, status: enrollment.status },
                data: { status }
            });
            if (count !== 1) {
                throw httpError(409, "This enrollment was changed at the same time. Please reload and try again.");
            }

            const wasHolding = holdsSeat(enrollment.status);
            const willHold = holdsSeat(status);
            if (!wasHolding && willHold) {
                if (!(await takeSeat(tx, enrollment.courseId))) {
                    throw httpError(400, "No seats left in this course");
                }
            } else if (wasHolding && !willHold) {
                await releaseSeat(tx, enrollment.courseId);
            }

            return await tx.courseEnrollment.findUnique({ where: { id } });
        });
        await Notify.enrollmentStatusChanged(updated);
        return updated;
    },

    async manualEnrollInCourse(studentUserId, courseId, centreId) {
        const user = await prisma.user.findFirst({
            where: { userId: studentUserId }
        });

        if (!user) {
            const error = new Error("Student with this ID not found");
            error.statusCode = 404;
            throw error;
        }

        const course = await prisma.course.findUnique({
            where: { id: courseId }
        });

        if (!course) {
            const error = new Error("Course not found");
            error.statusCode = 404;
            throw error;
        }

        if (course.trainingCentreId !== centreId) {
            const error = new Error("Course does not belong to this training center");
            error.statusCode = 403;
            throw error;
        }

        if (course.status !== "ACTIVE") {
            const error = new Error("Course is not active for enrollment");
            error.statusCode = 400;
            throw error;
        }

        const existingEnrollment = await prisma.courseEnrollment.findUnique({
            where: {
                userId_courseId: {
                    userId: user.id,
                    courseId
                }
            }
        });

        if (existingEnrollment) {
            const error = new Error("User is already enrolled in this course");
            error.statusCode = 400;
            throw error;
        }

        const enrollment = await createEnrollmentWithSeat({
            userId: user.id,
            courseId,
            fullName: user.fullName,
            email: user.email,
            phone: user.phone || "",
            courseName: course.courseName,
            status: "APPROVED"
        });
        await Notify.enrolledByCentre(enrollment);
        return enrollment;
    }
};

module.exports = CourseEnrollmentService;
