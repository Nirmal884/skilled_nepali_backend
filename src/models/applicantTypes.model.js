const prisma = require('../config/db');

const ApplicantTypeModel = {

    async createApplicantType(applicantTypeName) {
        return await prisma.applicantType.create({
            data: { applicantTypeName },
        });
    },

    // Public list (registration and profile dropdowns): live types only.
    async getApplicantTypes(page, limit, search) {
        const skip = page ? (page - 1) * limit : 0;
        const take = limit ? limit : 10;

        const whereCondition = { deletedAt: null };
        if (search) {
            whereCondition.applicantTypeName = {
                contains: search,
                mode: 'insensitive'
            };
        }

        const applicantType = await prisma.applicantType.findMany({
            take: take,
            skip: skip,
            where: whereCondition,
            select: {
                id: true,
                applicantTypeName: true,
            },
            orderBy: { createdAt: 'desc' },
        })
        const count = await prisma.applicantType.count({ where: whereCondition });
        return { applicantType, count };
    },

    // Admin list: also how many active users have each type.
    async listForAdmin(page, limit, search) {
        const where = { deletedAt: null };
        if (search) {
            where.applicantTypeName = { contains: search, mode: 'insensitive' };
        }
        const [applicantTypes, count] = await prisma.$transaction([
            prisma.applicantType.findMany({
                where,
                skip: (page - 1) * limit,
                take: limit,
                orderBy: { applicantTypeName: 'asc' },
                select: {
                    id: true,
                    applicantTypeName: true,
                    createdAt: true,
                    _count: { select: { users: { where: { deletedAt: null } } } },
                },
            }),
            prisma.applicantType.count({ where }),
        ]);
        return {
            applicantTypes: applicantTypes.map(({ _count, ...type }) => ({ ...type, usersCount: _count.users })),
            count,
        };
    },

    // Includes deleted rows: the name column is unique across both.
    async findByNameIncludingDeleted(applicantTypeName) {
        return await prisma.applicantType.findFirst({
            where: { applicantTypeName: { equals: applicantTypeName, mode: 'insensitive' } },
        });
    },

    async findActiveById(id) {
        return await prisma.applicantType.findFirst({ where: { id, deletedAt: null } });
    },

    async restoreApplicantType(id, applicantTypeName) {
        return await prisma.applicantType.update({
            where: { id },
            data: { deletedAt: null, applicantTypeName },
        });
    },

    async renameApplicantType(id, applicantTypeName) {
        return await prisma.applicantType.update({
            where: { id },
            data: { applicantTypeName },
        });
    },

    async deleteApplicantType(id) {
        return await prisma.applicantType.update({
            where: { id },
            data: { deletedAt: new Date() },
        });
    },

}

module.exports = ApplicantTypeModel;
