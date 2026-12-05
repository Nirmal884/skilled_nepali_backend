// What sends an in-app notification, one function per event.
//
// Services call these after their change is saved. Each one loads the little it needs
// and never throws: a notification that cannot be sent is logged and must not fail
// the action that caused it.
//
// `link` is a CMS path. The CMS opens it directly; the web site opens it in the CMS.
const prisma = require("../config/db");
const { notifyUsers, notifyAdmins } = require("./notification.service");

const safe = (name, fn) => async (...args) => {
    try {
        await fn(...args);
    } catch (error) {
        console.error(`Notification "${name}" could not be sent:`, error.message);
    }
};

const ROLE_LABEL = { JOBSEEKER: "jobseeker", EMPLOYER: "employer", TRAINING_CENTRE: "training centre", ADMIN: "admin" };
const APPLICATION_STATUS_LABEL = {
    APPLIED: "Applied", REVIEWING: "In review", SHORTLISTED: "Shortlisted", REJECTED: "Not selected", HIRED: "Hired",
};
const ENROLLMENT_STATUS_LABEL = {
    PENDING: "Pending", APPROVED: "Approved", REJECTED: "Not approved", CANCELLED: "Cancelled", COMPLETED: "Completed",
};
const TICKET_STATUS_LABEL = {
    OPEN: "Open", IN_PROGRESS: "In progress", WAITING_ON_USER: "Waiting for your reply",
    RESOLVED: "Resolved", CLOSED: "Closed", CANCELLED: "Cancelled",
};
const displayName = (user) => user?.companyName || user?.centreName || user?.fullName || "A user";

// ---------- Accounts

// Employers and training centres need admin approval before they can post.
const signupNeedsReview = safe("signupNeedsReview", async (user) => {
    if (!["EMPLOYER", "TRAINING_CENTRE"].includes(user?.role)) return;
    await notifyAdmins({
        type: "ADMIN_NEW_SIGNUP",
        title: `New ${ROLE_LABEL[user.role]} waiting for approval`,
        body: `${displayName(user)} (${user.email}) signed up.`,
        link: "/users",
    });
});

const businessDocumentUploaded = safe("businessDocumentUploaded", async (user) => {
    await notifyAdmins({
        type: "ADMIN_DOCUMENT_UPLOADED",
        title: "Business document waiting for verification",
        body: `${displayName(user)} uploaded a business document.`,
        link: "/users",
    });
});

// `before` and `after` are the user before and after the admin's change.
const accountReviewed = safe("accountReviewed", async (before, after) => {
    if (!before || !after) return;
    if (!before.isAdminApproved && after.isAdminApproved) {
        const next = after.role === "TRAINING_CENTRE"
            ? "You can now publish courses and manage enrollments."
            : after.role === "EMPLOYER" ? "You can now post jobs and request candidate profiles." : "";
        await notifyUsers([after.id], {
            type: "ACCOUNT_APPROVED", title: "Your account is approved", body: next || null, link: "/dashboard",
        });
    } else if (before.isAdminApproved && after.isAdminApproved === false) {
        await notifyUsers([after.id], {
            type: "ACCOUNT_APPROVAL_REMOVED",
            title: "Your account approval was withdrawn",
            body: "Contact support if you think this is a mistake.",
            link: "/support",
        });
    }
    if (before.verificationStatus !== after.verificationStatus) {
        if (after.verificationStatus === "VERIFIED") {
            await notifyUsers([after.id], {
                type: "DOCUMENT_VERIFIED", title: "Your business document is verified", body: null, link: "/profile",
            });
        } else if (after.verificationStatus === "REJECTED") {
            await notifyUsers([after.id], {
                type: "DOCUMENT_REJECTED",
                title: "Your business document was not accepted",
                body: "Upload a clear, valid registration document from your profile.",
                link: "/profile",
            });
        }
    }
});

// ---------- Jobs

const jobSubmitted = safe("jobSubmitted", async (job, { isUpdated } = {}) => {
    const employer = await prisma.user.findUnique({ where: { id: job.userId }, select: { fullName: true, companyName: true } });
    await notifyAdmins({
        type: "ADMIN_JOB_PENDING",
        title: `Job waiting for approval: ${job.title}`,
        body: `${displayName(employer)} ${isUpdated ? "edited" : "posted"} this job.`,
        link: "/job-management",
    });
});

const jobReviewed = safe("jobReviewed", async (job, status) => {
    if (!job?.userId) return;
    const approved = String(status).toUpperCase() === "APPROVED";
    await notifyUsers([job.userId], approved
        ? { type: "JOB_APPROVED", title: `Your job is live: ${job.title}`, body: "Job seekers can now find it and apply.", link: "/my-jobs" }
        : { type: "JOB_REJECTED", title: `Your job wasn't approved: ${job.title}`, body: "Edit the job and submit it again.", link: "/my-jobs" });
});

const jobDeletionRequested = safe("jobDeletionRequested", async (job) => {
    await notifyAdmins({
        type: "ADMIN_JOB_DELETION_REQUEST",
        title: `Deletion requested: ${job.title}`,
        body: job.deletionReason ? `Reason: ${job.deletionReason}` : null,
        link: "/admin/delete-requests",
    });
});

const jobDeletionReviewed = safe("jobDeletionReviewed", async (job, approved) => {
    if (!job?.userId) return;
    await notifyUsers([job.userId], approved
        ? { type: "JOB_DELETION_APPROVED", title: `Your job was deleted: ${job.title}`, body: "Your deletion request was approved.", link: "/my-jobs" }
        : { type: "JOB_DELETION_DECLINED", title: `Deletion request declined: ${job.title}`, body: "The job stays live. Contact support if you need help.", link: "/my-jobs" });
});

// ---------- Applications

const newApplication = safe("newApplication", async (application) => {
    const [job, applicant] = await Promise.all([
        prisma.jobs.findUnique({ where: { id: application.jobId }, select: { title: true, userId: true } }),
        prisma.user.findUnique({ where: { id: application.userId }, select: { fullName: true } }),
    ]);
    if (!job) return;
    await notifyUsers([job.userId], {
        type: "NEW_APPLICATION",
        title: `New application for ${job.title}`,
        body: `${applicant?.fullName || "A job seeker"} applied.`,
        link: "/received-applications",
    });
});

const applicationStatusChanged = safe("applicationStatusChanged", async (application) => {
    const job = await prisma.jobs.findUnique({ where: { id: application.jobId }, select: { title: true } });
    await notifyUsers([application.userId], {
        type: "APPLICATION_STATUS",
        title: `Application update: ${job?.title || "your job application"}`,
        body: `Your application status is now ${APPLICATION_STATUS_LABEL[application.status] || application.status}.`,
        link: "/my-applications",
    });
});

// ---------- Courses

const courseSubmitted = safe("courseSubmitted", async (course) => {
    const centre = await prisma.user.findUnique({ where: { id: course.trainingCentreId }, select: { fullName: true, centreName: true } });
    await notifyAdmins({
        type: "ADMIN_COURSE_PENDING",
        title: `Course waiting for approval: ${course.courseName}`,
        body: `${displayName(centre)} added this course.`,
        link: "/course-management",
    });
});

// `before` is the course before the admin set `status` (ACTIVE approves, DELETED rejects).
const courseReviewed = safe("courseReviewed", async (before, status) => {
    if (!before?.trainingCentreId || (before.status === status && !before.deleteRequestedOn)) return;
    const name = before.courseName;
    let content = null;
    if (status === "ACTIVE" && before.deleteRequestedOn) {
        content = { type: "COURSE_DELETION_DECLINED", title: `Deletion request declined: ${name}`, body: "The course stays live." };
    } else if (status === "ACTIVE") {
        content = { type: "COURSE_APPROVED", title: `Your course is live: ${name}`, body: "Students can now find it and enroll." };
    } else if (status === "DELETED") {
        content = before.status === "PENDING"
            ? { type: "COURSE_REJECTED", title: `Your course wasn't approved: ${name}`, body: "Contact support if you need help." }
            : { type: "COURSE_REMOVED", title: `Your course was removed: ${name}`, body: "Contact support if you need help." };
    }
    if (content) await notifyUsers([before.trainingCentreId], { ...content, link: "/course-management" });
});

const courseDeletionRequested = safe("courseDeletionRequested", async (course) => {
    await notifyAdmins({
        type: "ADMIN_COURSE_DELETION_REQUEST",
        title: `Deletion requested: ${course.courseName}`,
        body: null,
        link: "/admin/course-delete-requests",
    });
});

// An admin deleted a course: approving the centre's request, or on their own.
const courseDeletedByAdmin = safe("courseDeletedByAdmin", async (course) => {
    if (!course?.trainingCentreId) return;
    await notifyUsers([course.trainingCentreId], course.deleteRequestedOn
        ? { type: "COURSE_DELETION_APPROVED", title: `Your course was deleted: ${course.courseName}`, body: "Your deletion request was approved.", link: "/course-management" }
        : { type: "COURSE_REMOVED", title: `Your course was removed: ${course.courseName}`, body: "Contact support if you need help.", link: "/course-management" });
});

const newEnrollment = safe("newEnrollment", async (enrollment) => {
    const course = await prisma.course.findUnique({ where: { id: enrollment.courseId }, select: { trainingCentreId: true } });
    if (!course) return;
    await notifyUsers([course.trainingCentreId], {
        type: "NEW_ENROLLMENT",
        title: `New enrollment in ${enrollment.courseName}`,
        body: `${enrollment.fullName} enrolled and is waiting for your review.`,
        link: "/enrollments",
    });
});

// A training centre enrolled a student by hand.
const enrolledByCentre = safe("enrolledByCentre", async (enrollment) => {
    await notifyUsers([enrollment.userId], {
        type: "ENROLLED",
        title: `You're enrolled in ${enrollment.courseName}`,
        body: "The training centre added you to this course.",
        link: "/training",
    });
});

const enrollmentStatusChanged = safe("enrollmentStatusChanged", async (enrollment) => {
    await notifyUsers([enrollment.userId], {
        type: "ENROLLMENT_STATUS",
        title: `Enrollment update: ${enrollment.courseName}`,
        body: `Your enrollment is now ${ENROLLMENT_STATUS_LABEL[enrollment.status] || enrollment.status}.`,
        link: "/training",
    });
});

const newCourseEnquiry = safe("newCourseEnquiry", async (enquiry) => {
    const course = await prisma.course.findUnique({ where: { id: enquiry.courseId }, select: { courseName: true, trainingCentreId: true } });
    if (!course) return;
    await notifyUsers([course.trainingCentreId], {
        type: "NEW_ENQUIRY",
        title: `New enquiry about ${course.courseName}`,
        body: `${enquiry.name} asked about this course.`,
        link: "/dashboard",
    });
});

// ---------- Profile requests

const profileRequestCreated = safe("profileRequestCreated", async (request) => {
    const employer = await prisma.user.findUnique({ where: { id: request.employerId }, select: { fullName: true, companyName: true } });
    await notifyAdmins({
        type: "ADMIN_PROFILE_REQUEST",
        title: "New candidate profile request",
        body: `${displayName(employer)} asked for ${request.noOfCandidates} candidate profile(s).`,
        link: "/admin/profile-requests",
    });
});

const profileRequestReviewed = safe("profileRequestReviewed", async (request) => {
    if (!request?.employerId || request.status === "PENDING") return;
    const approved = request.status === "APPROVED";
    await notifyUsers([request.employerId], {
        type: approved ? "PROFILE_REQUEST_APPROVED" : "PROFILE_REQUEST_REJECTED",
        title: approved ? "Your profile request is approved" : "Your profile request wasn't approved",
        body: request.adminNote || (approved ? "You can now view the matching candidates." : null),
        link: "/profile-requests",
    });
});

// ---------- Support tickets. A ticket belongs to the account with the ticket's email.

const ticketOwnerId = async (ticket) => {
    if (!ticket?.email) return null;
    const user = await prisma.user.findFirst({
        where: { email: { equals: ticket.email.trim(), mode: "insensitive" }, deletedAt: null },
        select: { id: true },
    });
    return user?.id || null;
};

const ticketCreated = safe("ticketCreated", async (ticket) => {
    await notifyAdmins({
        type: "ADMIN_NEW_TICKET",
        title: `New support ticket ${ticket.ticketNumber}`,
        body: `${ticket.name}: ${ticket.subject}`,
        link: "/admin/tickets",
    });
});

const ticketReplied = safe("ticketReplied", async (ticket, { byAdmin }) => {
    if (byAdmin) {
        const ownerId = await ticketOwnerId(ticket);
        await notifyUsers([ownerId], {
            type: "TICKET_REPLY",
            title: `New reply on ticket ${ticket.ticketNumber}`,
            body: ticket.subject,
            link: "/support",
        });
    } else {
        await notifyAdmins({
            type: "ADMIN_TICKET_REPLY",
            title: `${ticket.name} replied on ticket ${ticket.ticketNumber}`,
            body: ticket.subject,
            link: "/admin/tickets",
        });
    }
});

const ticketStatusChanged = safe("ticketStatusChanged", async (ticket, oldStatus) => {
    if (!ticket?.status || ticket.status === oldStatus) return;
    const ownerId = await ticketOwnerId(ticket);
    await notifyUsers([ownerId], {
        type: "TICKET_STATUS",
        title: `Ticket ${ticket.ticketNumber}: ${TICKET_STATUS_LABEL[ticket.status] || ticket.status}`,
        body: ticket.subject,
        link: "/support",
    });
});

// ---------- Billing

const SUBSCRIPTION_COPY = {
    ACTIVE: { type: "SUBSCRIPTION_ACTIVE", title: "Your subscription is active", body: "Your plan's features are ready to use." },
    REACTIVATED: { type: "SUBSCRIPTION_ACTIVE", title: "Payment received", body: "Your subscription is active again." },
    PAST_DUE: {
        type: "PAYMENT_FAILED", title: "Your subscription payment failed",
        body: "We'll try again automatically. Check your payment method to keep your plan.",
    },
    CANCELLED: { type: "SUBSCRIPTION_CANCELLED", title: "Your subscription was cancelled", body: "You can subscribe again at any time." },
    COMPLETED: { type: "SUBSCRIPTION_ENDED", title: "Your subscription has ended", body: "Subscribe again to keep your plan's features." },
    UPGRADED: { type: "SUBSCRIPTION_UPGRADED", title: "Your plan was upgraded", body: "Your new plan's features are ready to use." },
};

// `change` is a new status (ACTIVE, PAST_DUE, CANCELLED, COMPLETED) or UPGRADED.
const subscriptionChanged = safe("subscriptionChanged", async (userId, change, previousStatus) => {
    const key = change === "ACTIVE" && previousStatus === "PAST_DUE" ? "REACTIVATED" : change;
    const copy = SUBSCRIPTION_COPY[key];
    if (!copy || !userId) return;
    await notifyUsers([userId], { ...copy, link: "/dashboard" });
});

module.exports = {
    signupNeedsReview, businessDocumentUploaded, accountReviewed,
    jobSubmitted, jobReviewed, jobDeletionRequested, jobDeletionReviewed,
    newApplication, applicationStatusChanged,
    courseSubmitted, courseReviewed, courseDeletionRequested, courseDeletedByAdmin,
    newEnrollment, enrolledByCentre, enrollmentStatusChanged, newCourseEnquiry,
    profileRequestCreated, profileRequestReviewed,
    ticketCreated, ticketReplied, ticketStatusChanged,
    subscriptionChanged,
};
