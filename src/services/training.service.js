const prisma = require('../config/db');
const TrainingModel = require('../models/training.model');
const { uploadToS3 } = require('../utils/s3Uploader');
const { parsePrice, parseSeats, resizeCourseSeats, httpError } = require('../utils/courseSeats');
const Notify = require('./notificationEvents');

const isTrue = (v) => v === 'true' || v === true;

// A paid course needs a price above zero; a free course never stores one.
const resolvePrice = (isFree, rawPrice) => {
    if (isFree) return null;
    const price = parsePrice(rawPrice);
    if (!price) throw httpError(400, "Price is required for a paid course");
    return price;
};

const TrainingService = {
    async createCourse(data, files, trainingCentreId) {
        const user = await prisma.user.findUnique({ where: { id: trainingCentreId } });
        if (!user) {
            throw new Error("User not found");
        }
        if (!user.isAdminApproved) {
            throw new Error("Forbidden: Your account must be approved by the admin to publish courses");
        }
        const {
            courseName,
            description,
            duration,
            durationHours,
            level,
            isFree,
            price,
            seats,
            isCertified,
            certBody,
            topics,
            mode,
            language,
            trainer,
            jobCategoryId,
        } = data;

        let imageUrl = null;
        let videoUrl = null;

        if (files) {
            if (files.image && files.image[0]) {
                const uploadedImage = await uploadToS3(
                    files.image[0].buffer,
                    files.image[0].originalname,
                    files.image[0].mimetype,
                    "courses/images"
                );
                imageUrl = uploadedImage.Location;
            }
            if (files.videoUrl && files.videoUrl[0]) {
                const uploadedVideo = await uploadToS3(
                    files.videoUrl[0].buffer,
                    files.videoUrl[0].originalname,
                    files.videoUrl[0].mimetype,
                    "courses/videos"
                );
                videoUrl = uploadedVideo.Location;
            }
        }

        const parsedIsFree = isTrue(isFree);
        const parsedIsCertified = isTrue(isCertified);
        const parsedSeats = parseSeats(seats ?? 0);
        const parsedPrice = resolvePrice(parsedIsFree, price);

        let parsedTopics = [];
        if (topics) {
            if (Array.isArray(topics)) {
                parsedTopics = topics;
            } else {
                try {
                    parsedTopics = JSON.parse(topics);
                } catch (e) {
                    parsedTopics = topics.split(',').map(t => t.trim()).filter(Boolean);
                }
            }
        }

        const resolvedJobCategoryId = jobCategoryId || category;
        const resolvedTrainer = trainer;

        const course = await TrainingModel.createCourse({
            courseName,
            description,
            duration,
            durationHours: durationHours || null,
            level,
            isFree: parsedIsFree,
            price: parsedPrice,
            seats: parsedSeats,
            // A new course has no enrollments, so every seat is free. seatsLeft is never taken from input.
            seatsLeft: parsedSeats,
            isCertified: parsedIsCertified,
            certBody: parsedIsCertified ? certBody : null,
            topics: parsedTopics,
            mode: mode || "ONLINE",
            language: language || null,
            image: imageUrl,
            videoUrl: videoUrl,
            trainer: resolvedTrainer,
            jobCategoryId: resolvedJobCategoryId,
            trainingCentreId
        });
        await Notify.courseSubmitted(course);
        return course;
    },

    async getAllCourses(page, limit, search, trainingCentreId) {
        const { courses, count } = await TrainingModel.getAllCourses(page, limit, search, trainingCentreId)
        return { courses, message: "Courses fetched successfully", count }
    },

    async getAllCoursesList(page, limit, search, status, filters) {
        const { courses, count } = await TrainingModel.getAllCoursesList(page, limit, search, status, filters)
        return { courses, message: "Courses fetched successfully", count }
    },

    async deleteCourse(id, user) {
        const course = await TrainingModel.getSingleCourseDetail(id);
        if (!course) {
            throw new Error("Course not found");
        }

        if (user && user.role === 'TRAINING_CENTRE') {
            if (course.trainingCentreId !== user.id) {
                throw new Error("Forbidden: You do not own this course");
            }

            if (course.status === 'ACTIVE') {
                const updatedCourse = await TrainingModel.requestCourseDeletion(id, "Requested by training centre");
                await Notify.courseDeletionRequested(updatedCourse);
                return {
                    course: updatedCourse,
                    message: "Course deletion request sent to admin for approval"
                };
            }
        }

        const deletedCourse = await TrainingModel.deleteCourse(id);
        if (user?.role === 'ADMIN') await Notify.courseDeletedByAdmin(course);
        return {
            course: deletedCourse,
            message: "Course deleted successfully"
        };
    },

    async editSelectedCourse(id, data, files, viewer) {
        const existing = await prisma.course.findFirst({
            where: { id, deletedAt: null },
            select: { trainingCentreId: true, isFree: true, price: true, seats: true }
        });
        const isAdmin = viewer?.role === 'ADMIN';
        const isOwner = viewer?.role === 'TRAINING_CENTRE' && existing?.trainingCentreId === viewer.id;
        // 404 (not 403) so other centres' course ids cannot be probed.
        if (!existing || (!isAdmin && !isOwner)) {
            throw httpError(404, "Course not found");
        }

        const {
            courseName,
            description,
            duration,
            durationHours,
            level,
            isFree,
            price,
            seats,
            isCertified,
            certBody,
            topics,
            mode,
            language,
            trainer,
            jobCategoryId,
        } = data;

        // Validate before uploading any files.
        const nextIsFree = isFree !== undefined ? isTrue(isFree) : existing.isFree;
        let nextPrice;
        if (nextIsFree) {
            nextPrice = null;
        } else if (price !== undefined) {
            nextPrice = resolvePrice(false, price);
        } else if (!existing.price) {
            throw httpError(400, "Price is required for a paid course");
        }
        const nextSeats = seats !== undefined ? parseSeats(seats) : undefined;
        // seatsLeft from the request is ignored: it is derived from enrollments.

        let imageUrl = undefined;
        let videoUrl = undefined;

        if (files) {
            if (files.image && files.image[0]) {
                const uploadedImage = await uploadToS3(
                    files.image[0].buffer,
                    files.image[0].originalname,
                    files.image[0].mimetype,
                    "courses/images"
                );
                imageUrl = uploadedImage.Location;
            }
            if (files.videoUrl && files.videoUrl[0]) {
                const uploadedVideo = await uploadToS3(
                    files.videoUrl[0].buffer,
                    files.videoUrl[0].originalname,
                    files.videoUrl[0].mimetype,
                    "courses/videos"
                );
                videoUrl = uploadedVideo.Location;
            }
        }

        const updateData = {
            ...(courseName && { courseName }),
            ...(description && { description }),
            ...(duration && { duration }),
            ...(durationHours !== undefined && { durationHours: durationHours || null }),
            ...(level && { level }),
            ...(isFree !== undefined && { isFree: nextIsFree }),
            ...(nextPrice !== undefined && { price: nextPrice }),
            ...(isCertified !== undefined && { isCertified: isCertified === 'true' || isCertified === true }),
            ...(certBody !== undefined && { certBody: certBody || null }),
            ...(mode && { mode }),
            ...(language !== undefined && { language: language || null }),
            ...(trainer && { trainer }),
            ...(jobCategoryId && { jobCategoryId }),
            ...(imageUrl && { image: imageUrl }),
            ...(videoUrl && { videoUrl })
        };

        if (topics) {
            let parsedTopics = [];
            if (Array.isArray(topics)) {
                parsedTopics = topics;
            } else {
                try {
                    parsedTopics = JSON.parse(topics);
                } catch (e) {
                    parsedTopics = topics.split(',').map(t => t.trim()).filter(Boolean);
                }
            }
            updateData.topics = parsedTopics;
        }

        // Total seats change together with seatsLeft in one conditional UPDATE (see courseSeats.js).
        if (nextSeats !== undefined && nextSeats !== existing.seats) {
            await prisma.$transaction((tx) => resizeCourseSeats(tx, id, nextSeats));
        }

        return await TrainingModel.updateCourse(id, updateData);
    },


    async adminApproveCourse(id, status) {
        const before = await prisma.course.findUnique({
            where: { id },
            select: { courseName: true, status: true, trainingCentreId: true, deleteRequestedOn: true },
        });
        const course = await TrainingModel.adminApproveCourse(id, status);
        await Notify.courseReviewed(before, course.status);
        return course;
    },

    async getSingleCourseDetail(id) {
        return await TrainingModel.getSingleCourseDetail(id)
    },

    async getCoursesDropdown(search, trainingCentreId) {
        return await TrainingModel.getCoursesDropdown(search, trainingCentreId);
    },

    async listDeleteRequestedCourses(page, limit) {
        const { courses, totalCourses } = await TrainingModel.listDeleteRequestedCourses(page, limit);
        return {
            courses,
            totalCourses,
            message: "Delete requested courses fetched successfully"
        };
    },

    async getAllTrainingCentres(page, limit, search, filters) {
        const result = await TrainingModel.getAllTrainingCentres(page, limit, search, filters);
        return {
            ...result,
            message: "Training centres fetched successfully"
        };
    },

    async getTrainingCentreDetails(id) {
        const centre = await TrainingModel.getTrainingCentreDetails(id);
        if (!centre) {
            throw new Error("Training centre not found");
        }
        return {
            centre,
            message: "Training centre details fetched successfully"
        };
    },

    async courseEnquiry(data) {
        const enquiry = await TrainingModel.courseEnquiry(data);
        await Notify.newCourseEnquiry(enquiry);
        return enquiry;
    },

    async getCourseEnquiries(userId) {
        const courseEnquiries = await TrainingModel.getCourseEnquiries(userId);
        return {
            courseEnquiries,
            message: "Course enquiries fetched successfully"
        }
    },

    async updateCourseEnquiryStatus(id, status) {
        const courseEnquiry = await TrainingModel.updateCourseEnquiryStatus(id, status);
        return {
            courseEnquiry,
            message: "Course enquiry updated successfully"
        }
    },

    async getTrainingCentreDashboardData(userId) {
        const { totalCourse, enrolledStudents, newEnquiriesCount, enquiryList, activeCoursesList } = await TrainingModel.getTrainingCentreDashboardData(userId);
        return {
            totalCourse,
            enrolledStudents,
            newEnquiriesCount,
            enquiryList,
            activeCoursesList
        }
    }
}

module.exports = TrainingService