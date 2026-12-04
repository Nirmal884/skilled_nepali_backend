const prisma = require("../config/db");

// Enrollment statuses that occupy a seat. REJECTED and CANCELLED give the seat back.
const SEAT_HOLDING_STATUSES = ["PENDING", "APPROVED", "COMPLETED"];
const holdsSeat = (status) => SEAT_HOLDING_STATUSES.includes(status);

const httpError = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

// seatsLeft is a counter kept in step with enrollments. Every change is one conditional UPDATE,
// so two people booking the last seat at the same time cannot both get it: Postgres locks the
// row, and the second UPDATE no longer matches "seatsLeft > 0".

// Take one seat on an active course. Returns false when the course is full (or not bookable).
async function takeSeat(tx, courseId) {
    const { count } = await tx.course.updateMany({
        where: { id: courseId, deletedAt: null, status: "ACTIVE", seatsLeft: { gt: 0 } },
        data: { seatsLeft: { decrement: 1 } }
    });
    return count === 1;
}

// Give one seat back, never going above the course's total seats.
async function releaseSeat(tx, courseId) {
    await tx.course.updateMany({
        where: { id: courseId, seatsLeft: { lt: prisma.course.fields.seats } },
        data: { seatsLeft: { increment: 1 } }
    });
}

// Change a course's total seats and shift seatsLeft by the same amount, in one UPDATE.
// Fails if fewer seats are asked for than students already hold.
async function resizeCourseSeats(tx, courseId, newSeats) {
    const course = await tx.course.findUnique({ where: { id: courseId }, select: { seats: true, seatsLeft: true } });
    if (!course) throw httpError(404, "Course not found");
    const delta = newSeats - course.seats;
    if (delta === 0) return;

    const { count } = await tx.course.updateMany({
        // seats must still be what we read, and seatsLeft must not go below zero.
        where: { id: courseId, seats: course.seats, seatsLeft: { gte: -delta } },
        data: { seats: newSeats, seatsLeft: { increment: delta } }
    });
    if (count === 1) return;

    const fresh = await tx.course.findUnique({ where: { id: courseId }, select: { seats: true, seatsLeft: true } });
    if (fresh && fresh.seats !== course.seats) {
        throw httpError(409, "The course was changed at the same time. Please reload and try again.");
    }
    const taken = (fresh?.seats ?? course.seats) - (fresh?.seatsLeft ?? course.seatsLeft);
    throw httpError(400, `Total seats cannot be less than the ${taken} seat(s) already taken.`);
}

// Course price is whole Nepali rupees. Accepts 5000, "5000", "5,000" or "5000.00".
function parsePrice(value) {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    const cleaned = String(value).replace(/[,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
        throw httpError(400, "Price must be a number, e.g. 5000");
    }
    return Math.round(Number(cleaned));
}

function parseSeats(value) {
    const seats = Number(value);
    if (!Number.isInteger(seats) || seats < 0) {
        throw httpError(400, "Seats must be a whole number of 0 or more");
    }
    return seats;
}

module.exports = {
    SEAT_HOLDING_STATUSES, holdsSeat, takeSeat, releaseSeat, resizeCourseSeats,
    parsePrice, parseSeats, httpError
};
