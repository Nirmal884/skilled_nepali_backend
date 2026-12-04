const prisma = require("../config/db");

const PlanModel = {
    // Create new plan
    async createPlan(data) {
        return await prisma.plan.create({
            data: {
                razorpayPlanId: data.razorpayPlanId,
                name: data.name,
                description: data.description || null,
                amount: data.amount,
                currency: data.currency || "INR",
                period: data.period,
                interval: data.interval || 1,
                planType: data.planType,
                forRole: data.forRole,
                isActive: data.isActive !== undefined ? data.isActive : true,
                features: data.features || [],
                jobPostingLimit: data.jobPostingLimit !== undefined ? data.jobPostingLimit : 5,
                coursePostingLimit: data.coursePostingLimit !== undefined ? data.coursePostingLimit : 5,
                featuredJobCount: data.featuredJobCount !== undefined ? data.featuredJobCount : 1,
                hasResumeAccess: data.hasResumeAccess !== undefined ? data.hasResumeAccess : false,
                hasDirectChat: data.hasDirectChat !== undefined ? data.hasDirectChat : false,
                hasCandidateAccess: data.hasCandidateAccess !== undefined ? data.hasCandidateAccess : false,
                employerVisibilityDuration: data.employerVisibilityDuration !== undefined ? data.employerVisibilityDuration : 1,
                searchVisibilityDuration: data.searchVisibilityDuration !== undefined ? data.searchVisibilityDuration : 1
            }
        });
    },

    // Find plan by database ID
    async findPlanById(id) {
        return await prisma.plan.findUnique({
            where: { id }
        });
    },

    // Find plan by Razorpay plan ID
    async findPlanByRazorpayId(razorpayPlanId) {
        return await prisma.plan.findUnique({
            where: { razorpayPlanId }
        });
    },

    // Toggle plan active/inactive status
    async togglePlanStatus(id, isActive) {
        return await prisma.plan.update({
            where: { id },
            data: { isActive }
        });
    },

    // Get all plans
    async getAllPlans(onlyActive = false, role) {
        const whereClause = onlyActive ? { isActive: true } : {};
        if (role) {
            whereClause.forRole = role;
        }
        return await prisma.plan.findMany({
            where: whereClause,
            orderBy: { createdAt: "desc" }
        });
    },

    //get all subscription list
    async getAllSubscriptionList(page=1,limit=10, search, status){
        const whereClause = {}

        if (search) {
            whereClause.OR = [
                {planId: {contains:search, mode:'insensitive'}},
                {razorpaySubId: {contains:search, mode:'insensitive'}}
            ]
        }

        if(status) {
            whereClause.status = status;
        }

        const skip = (page - 1) * limit

        const [subscriptionList, count, active, pastDue] = await Promise.all([
            prisma.subscriptions.findMany({
                where: whereClause,
                orderBy: {createdAt: "desc"},
                include:{
                    user:{
                        select:{
                            fullName:true,
                            email:true,
                            companyName:true,
                            centreName:true
                        }
                    },
                    planDetails:{
                        select:{
                            name: true,
                            description: true,
                            amount: true,
                            currency: true,
                            period: true,
                            planType: true,
                        }
                    }
                },
                skip,
                take:limit
            }),
            prisma.subscriptions.count({where:whereClause}),
            prisma.subscriptions.count({where:{...whereClause,status:"ACTIVE"}}),
            prisma.subscriptions.count({where:{...whereClause,status:"PAST_DUE"}})
        ])
        return {subscriptionList,count,active,pastDue};
    }
};

module.exports = PlanModel;
