const UserModel = require("../models/user.model");
const ProfileRequestModel = require("../models/profileRequest.model");
const prisma = require("../config/db");
const { uploadToS3 } = require("../utils/s3Uploader");
const bcrypt = require("bcryptjs");
const jwt = require('jsonwebtoken');
const TokenService = require("./token.service");
const { getPlanLimitsForUser } = require("../utils/featureMatrix");
const { sendOtpEmail, sendPasswordResetConfirmationEmail, sendAccountCreationConfirmationEmail, sendMailToAdminWhenNewUserCreated } = require("./emailSend.service");

const crypto = require("crypto");
const EmailVerification = require("./emailVerification.service");
const Notify = require("./notificationEvents");

const RESET_TOKEN_PURPOSE = "pwd_reset";
const RESET_TOKEN_EXPIRY = "10m";

const getResetSecret = () => {
    const secret = process.env.JWT_RESET_SECRET || process.env.JWT_SECRET;
    if (!secret) throw new Error("JWT secret is not configured");
    return secret;
};

const passwordFingerprint = (passwordHash) =>
    crypto.createHash("sha256").update(String(passwordHash || "")).digest("hex").slice(0, 32);

const UserService = {
    async createUser(data, files) {

        const PUBLIC_REGISTRATION_ROLES = ['JOBSEEKER', 'EMPLOYER', 'TRAINING_CENTRE'];


        if (!PUBLIC_REGISTRATION_ROLES.includes(data.role)) {
            const error = new Error("Invalid role");
            error.statusCode = 400;
            throw error;
        }

        const existingUser = await UserModel.findUserByEmail(data.email)
        if (existingUser) {
            const error = new Error("An account with this email already exists. Sign in instead.");
            error.statusCode = 409;
            throw error;
        }

        // Hash password
        if (data.password) {
            data.password = await bcrypt.hash(data.password, 10);
        }
        if (data.country) {
            data.country = parseInt(data.country);
        }
        if (data.experience) {
            data.experience = parseFloat(data.experience);
        }

        if (files) {
            if (files.resume) {
                const uploadedResume = await uploadToS3(files.resume[0].buffer, files.resume[0].originalname, files.resume[0].mimetype, "documents");
                data.resume = uploadedResume.Location;
            }
            if (files.companyLogo) {
                const uploadedCompanyLogo = await uploadToS3(files.companyLogo[0].buffer, files.companyLogo[0].originalname, files.companyLogo[0].mimetype, "images");
                data.companyLogo = uploadedCompanyLogo.Location;
            }
            if (files.centreLogo) {
                const uploadedCentreLogo = await uploadToS3(files.centreLogo[0].buffer, files.centreLogo[0].originalname, files.centreLogo[0].mimetype, "images");
                data.centreLogo = uploadedCentreLogo.Location;
            }
        }

        const user = await UserModel.createUser(data)
        await sendMailToAdminWhenNewUserCreated(user);
        await Notify.signupNeedsReview(user);

        // Jobseekers confirm their email first; the welcome email follows once they do.
        const emailVerificationRequired = EmailVerification.needsEmailVerification(user);
        let verificationEmailSent = false;
        if (emailVerificationRequired) {
            verificationEmailSent = await EmailVerification.sendForNewUser(user);
        } else {
            await sendAccountCreationConfirmationEmail(user.fullName, user.email, user.role);
        }

        // Only what the sign-up page needs; never the password hash.
        const userData = {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            emailVerificationRequired,
            verificationEmailSent,
        };
        const message = emailVerificationRequired
            ? "Account created. Check your email to confirm your address."
            : "User created successfully";
        return { userData, message };
    },
    async login(email, password, { userAgent = '', ipAddress = '' } = {}) {

        const user = await UserModel.findUserByEmail(email);
        if (!user) {
            const error = new Error('Invalid Credentials')
            error.statusCode = 401;
            throw error;
        }

        const isPasswordMatch = await bcrypt.compare(password, user.password);
        if (!isPasswordMatch) {
            const error = new Error("Invalid Credentials")
            error.statusCode = 401;
            throw error
        }

        // Checked after the password, so this answer does not reveal which emails have accounts.
        if (EmailVerification.needsEmailVerification(user)) {
            const error = new Error("Please confirm your email address before signing in. Check your inbox for the link.");
            error.statusCode = 403;
            error.code = "EMAIL_NOT_VERIFIED";
            throw error;
        }

        const {
            accessToken,
            rawRefreshToken,
            accessCookieOptions,
            refreshCookieOptions
        } = await TokenService.generateTokens(user, { userAgent, ipAddress });

        return ({
            message: "Successfully logged in",
            token: accessToken,
            accessToken,
            rawRefreshToken,
            accessCookieOptions,
            refreshCookieOptions,
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
                name: user.fullName,
                companyName: user.companyName,
                companyLogo: user.companyLogo,
                centreName: user.centreName,
                centreLogo: user.centreLogo,
                resume: user.resume
            }
        })

    },

    async sendOtpForPasswordChange(email) {
        const clean = typeof email === "string" ? email.trim() : "";
        if (!clean) {
            const error = new Error("Email is required");
            error.statusCode = 400;
            throw error;
        }
        // Same answer whether or not the account exists, so this cannot be used to find out who is registered.
        const message = "If an account uses this email, we've sent a 6-digit code to it.";
        const user = await UserModel.findUserByEmail(clean);
        if (!user) return { message };

        const { otp } = await UserModel.sendOtpForPasswordChange(user.email);
        await sendOtpEmail(user.email, otp);
        return { message };
    },

    async verifyOtpForPasswordChange(email, otp) {
        const user = await UserModel.verifyOtpForPasswordChange(email, otp);
        // Short-lived token proving OTP ownership. It is bound to the current
        // password hash, so it stops working once the password is changed.
        const resetToken = jwt.sign(
            { sub: user.id, purpose: RESET_TOKEN_PURPOSE, pwh: passwordFingerprint(user.password) },
            getResetSecret(),
            { expiresIn: RESET_TOKEN_EXPIRY }
        );
        return { resetToken, message: "OTP verified successfully" };
    },

    async changePassword(resetToken, password) {
        const invalid = () => {
            const error = new Error("Invalid or expired reset session. Please verify OTP again.");
            error.statusCode = 401;
            return error;
        };
        if (!resetToken) throw invalid();
        if (!password || typeof password !== "string" || password.length < 8) {
            const error = new Error("Password must be at least 8 characters");
            error.statusCode = 400;
            throw error;
        }

        let payload;
        try {
            payload = jwt.verify(resetToken, getResetSecret());
        } catch {
            throw invalid();
        }
        if (payload.purpose !== RESET_TOKEN_PURPOSE || !payload.sub) throw invalid();

        const existingUser = await UserModel.findActiveUserById(payload.sub);
        if (!existingUser || passwordFingerprint(existingUser.password) !== payload.pwh) throw invalid();

        const userId = existingUser.id;
        const hashedPassword = await bcrypt.hash(password, 10);
        const user = await UserModel.changePassword(userId, hashedPassword);
        await TokenService.revokeAllUserTokens(userId);
        if (user && user.email) {
            await sendPasswordResetConfirmationEmail(user.email);
        }
        return { message: "Password changed successfully" };
    },

    async updateLogo(userId, role, files) {
        if (files.companyLogo) {
            const uploadedLogo = await uploadToS3(files.companyLogo[0].buffer, files.companyLogo[0].originalname, files.companyLogo[0].mimetype, "images");
            const updatedUser = await UserModel.updateLogo(userId, role, uploadedLogo.Location);
            return { updatedUser, message: "Logo updated successfully" };
        }
        if (files.centreLogo) {
            const uploadedLogo = await uploadToS3(files.centreLogo[0].buffer, files.centreLogo[0].originalname, files.centreLogo[0].mimetype, "images");
            const updatedUser = await UserModel.updateLogo(userId, role, uploadedLogo.Location);
            delete updatedUser.password;
            return { updatedUser, message: "Logo updated successfully" };
        }
        if (files.profilePicture) {
            const uploadedPic = await uploadToS3(files.profilePicture[0].buffer, files.profilePicture[0].originalname, files.profilePicture[0].mimetype, "images");
            const updatedUser = await UserModel.updateLogo(userId, role, uploadedPic.Location);
            return { updatedUser, message: "Profile picture updated successfully" };
        }
    },

    async updateResume(userId, files) {
        if (files.resume) {
            const uploadedResume = await uploadToS3(files.resume[0].buffer, files.resume[0].originalname, files.resume[0].mimetype, "documents");
            const updatedUser = await UserModel.updateResume(userId, uploadedResume.Location);
            return { updatedUser, message: "Resume updated successfully" };
        }
        throw new Error("Resume file is required");
    },

    async getAllUsers(role, search, page, limit) {
        const { users, count } = await UserModel.getAllUsers(role, search, Number(page), Number(limit));
        return { users, count, message: "Users fetched successfully" };
    },

    async deleteUser(userId) {
        const deletedUser = await UserModel.deleteUser(userId);
        await TokenService.revokeAllUserTokens(userId);
        // Drop any open chat sockets. Every socket joins a room named after its user id.
        // Required lazily: app.js loads the routes that load this service.
        try {
            const { io } = require('../app');
            io?.in(userId).disconnectSockets(true);
        } catch (err) {
            console.error('Could not disconnect sockets for deleted user', userId, err.message);
        }
        return { deletedUser, message: "User deleted successfully" };
    },

    async verifyPhone(phone) {
        const user = await UserModel.verifyPhone(phone);
        if (!user) {
            const error = new Error("User not found")
            error.statusCode = 404;
            throw error;
        }
        return { user, message: "Phone verified successfully" };
    },

    async getUserProfile(userId) {
        const user = await UserModel.getUserProfile(userId);
        if (user) {
            const { limits, planType, planName } = await getPlanLimitsForUser(userId, user.role);
            user.planLimits = limits;
            user.activePlanType = planType;
            user.activePlanName = planName;

            if (user.companyProfile) {
                user.address = user.companyProfile.address;
                user.about = user.companyProfile.about;
                user.website = user.companyProfile.website;
                user.latitude = user.companyProfile.latitude;
                user.longitude = user.companyProfile.longitude;
            }

            if (user.trainingCentreProfile) {
                user.centreName = user.trainingCentreProfile.centreName || user.centreName;
                user.tagline = user.trainingCentreProfile.tagline;
                user.centreType = user.trainingCentreProfile.centreType;
                user.registrationNumber = user.trainingCentreProfile.registrationNumber;
                user.affiliationNumber = user.trainingCentreProfile.affiliationNumber;
                user.establishedYear = user.trainingCentreProfile.establishedYear;
                user.contactPerson = user.trainingCentreProfile.contactPerson;
                user.contactDesignation = user.trainingCentreProfile.contactDesignation;
                user.primaryPhone = user.trainingCentreProfile.primaryPhone || user.phone;
                user.alternativePhone = user.trainingCentreProfile.alternativePhone;
                user.officialEmail = user.trainingCentreProfile.officialEmail || user.email;
                user.website = user.trainingCentreProfile.website;
                user.facebookUrl = user.trainingCentreProfile.facebookUrl;
                user.linkedinUrl = user.trainingCentreProfile.linkedinUrl;
                user.youtubeUrl = user.trainingCentreProfile.youtubeUrl;
                user.address = user.trainingCentreProfile.address;
                user.city = user.trainingCentreProfile.city;
                user.district = user.trainingCentreProfile.district;
                user.province = user.trainingCentreProfile.province;
                user.postalCode = user.trainingCentreProfile.postalCode;
                user.latitude = user.trainingCentreProfile.latitude;
                user.longitude = user.trainingCentreProfile.longitude;
                user.about = user.trainingCentreProfile.about;
                user.facilities = user.trainingCentreProfile.facilities || [];
                user.specializations = user.trainingCentreProfile.specializations || [];
                user.operatingHours = user.trainingCentreProfile.operatingHours;
                user.coverImage = user.trainingCentreProfile.coverImage;
            }
        }
        return { user, message: "User profile fetched successfully" };
    },

    async updateProfile(userId, data, { isAdmin = false } = {}) {
        await UserModel.updateProfile(userId, data, { isAdmin });
        const userProfile = await UserModel.getUserProfile(userId);
        if (userProfile) {
            const { limits, planType, planName } = await getPlanLimitsForUser(userId, userProfile.role);
            userProfile.planLimits = limits;
            userProfile.activePlanType = planType;
            userProfile.activePlanName = planName;

            if (userProfile.companyProfile) {
                userProfile.address = userProfile.companyProfile.address;
                userProfile.about = userProfile.companyProfile.about;
                userProfile.website = userProfile.companyProfile.website;
                userProfile.latitude = userProfile.companyProfile.latitude;
                userProfile.longitude = userProfile.companyProfile.longitude;
            }

            if (userProfile.trainingCentreProfile) {
                userProfile.centreName = userProfile.trainingCentreProfile.centreName || userProfile.centreName;
                userProfile.tagline = userProfile.trainingCentreProfile.tagline;
                userProfile.centreType = userProfile.trainingCentreProfile.centreType;
                userProfile.registrationNumber = userProfile.trainingCentreProfile.registrationNumber;
                userProfile.affiliationNumber = userProfile.trainingCentreProfile.affiliationNumber;
                userProfile.establishedYear = userProfile.trainingCentreProfile.establishedYear;
                userProfile.contactPerson = userProfile.trainingCentreProfile.contactPerson;
                userProfile.contactDesignation = userProfile.trainingCentreProfile.contactDesignation;
                userProfile.primaryPhone = userProfile.trainingCentreProfile.primaryPhone || userProfile.phone;
                userProfile.alternativePhone = userProfile.trainingCentreProfile.alternativePhone;
                userProfile.officialEmail = userProfile.trainingCentreProfile.officialEmail || userProfile.email;
                userProfile.website = userProfile.trainingCentreProfile.website;
                userProfile.facebookUrl = userProfile.trainingCentreProfile.facebookUrl;
                userProfile.linkedinUrl = userProfile.trainingCentreProfile.linkedinUrl;
                userProfile.youtubeUrl = userProfile.trainingCentreProfile.youtubeUrl;
                userProfile.address = userProfile.trainingCentreProfile.address;
                userProfile.city = userProfile.trainingCentreProfile.city;
                userProfile.district = userProfile.trainingCentreProfile.district;
                userProfile.province = userProfile.trainingCentreProfile.province;
                userProfile.postalCode = userProfile.trainingCentreProfile.postalCode;
                userProfile.latitude = userProfile.trainingCentreProfile.latitude;
                userProfile.longitude = userProfile.trainingCentreProfile.longitude;
                userProfile.about = userProfile.trainingCentreProfile.about;
                userProfile.facilities = userProfile.trainingCentreProfile.facilities || [];
                userProfile.specializations = userProfile.trainingCentreProfile.specializations || [];
                userProfile.operatingHours = userProfile.trainingCentreProfile.operatingHours;
                userProfile.coverImage = userProfile.trainingCentreProfile.coverImage;
            }
        }
        return { updatedUser: userProfile, message: "Profile updated successfully" };
    },
    async createOrUpdateExperience(userId, data, ownerId = null) {
        const experience = await UserModel.createOrUpdateExperience(userId, data, ownerId);
        return { experience, message: "Experience created or updated successfully" };
    },
    async deleteExperience(experienceId, ownerId = null) {
        const deletedExperience = await UserModel.deleteExperience(experienceId, ownerId);
        return { deletedExperience, message: "Experience deleted successfully" };
    },
    async createOrUpdateEducation(userId, data, ownerId = null) {
        const education = await UserModel.createOrUpdateEducation(userId, data, ownerId);
        return { education, message: "Education details created or updated successfully" };
    },
    async deleteEducation(educationId, ownerId = null) {
        const deletedEducation = await UserModel.deleteEducation(educationId, ownerId);
        return { deletedEducation, message: "Education details deleted successfully" };
    },
    async createOrUpdateCertification(userId, data, ownerId = null) {
        const certification = await UserModel.createOrUpdateCertification(userId, data, ownerId);
        return { certification, message: "Certification Created or Updated successfully" }
    },
    async deleteCertification(certificationId, ownerId = null) {
        const deletedCertification = await UserModel.deleteCertification(certificationId, ownerId);
        return { deletedCertification, message: "Certification deleted successfully" };
    },

    /**
     * Who may read a full user profile:
     *  - the user themselves
     *  - admins
     *  - an employer, for a jobseeker who applied to one of their jobs or who
     *    appears in one of their APPROVED profile requests
     */
    async canViewProfile(viewer, targetUserId) {
        if (!viewer || !targetUserId) return false;
        if (viewer.id === targetUserId) return true;
        if (viewer.role === 'ADMIN') return true;
        if (viewer.role !== 'EMPLOYER') return false;

        const applied = await prisma.jobApplication.count({
            where: { userId: targetUserId, job: { userId: viewer.id } }
        });
        if (applied > 0) return true;

        const approvedRequests = await prisma.profileRequest.findMany({
            where: { employerId: viewer.id, status: 'APPROVED', deletedAt: null },
            select: { jobCategoryId: true, noOfCandidates: true }
        });
        for (const request of approvedRequests) {
            const candidates = await ProfileRequestModel.getMatchingCandidates(request.jobCategoryId, request.noOfCandidates);
            if (candidates.some((candidate) => candidate.id === targetUserId)) return true;
        }
        return false;
    },

    async listAllUsersForDropdown(page, limit, role, includeId = false) {
        const { users, count } = await UserModel.listAllUsersForDropdown(Number(page), Number(limit), role, includeId)
        return {
            users: users,
            count: count,
            currentPage: page,
            totalPages: Math.ceil(count / limit),
            message: "Users fetched successfully"
        }

    },

    async uploadBusinessDocument(userId, files) {
        if (!files || !files.businessDocument) {
            throw new Error("Business document is required");
        }
        const file = files.businessDocument[0];
        const uploadedDoc = await uploadToS3(file.buffer, file.originalname, file.mimetype, "documents");
        const updatedUser = await UserModel.updateVerificationDocument(userId, uploadedDoc.Location);
        await Notify.businessDocumentUploaded(updatedUser);
        const { password, ...cleanedResponse } = updatedUser;
        return { cleanedResponse, message: "Business verification document uploaded successfully. Status set to Pending Verification." };
    },

    async adminVerifyUser(userId, { isAdminApproved, verificationStatus }) {
        const updateData = {};
        if (isAdminApproved !== undefined) {
            updateData.isAdminApproved = isAdminApproved;
        }
        if (verificationStatus !== undefined) {
            updateData.verificationStatus = verificationStatus;
            if (verificationStatus === "VERIFIED") {
                updateData.isVerified = true;
            } else if (verificationStatus === "REJECTED" || verificationStatus === "UNVERIFIED") {
                updateData.isVerified = false;
            }
        }
        const before = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, role: true, isAdminApproved: true, verificationStatus: true },
        });
        const updatedUser = await UserModel.adminVerifyUser(userId, updateData);
        await Notify.accountReviewed(before, updatedUser);
        const { password, ...cleanedResponse } = updatedUser;
        return cleanedResponse;
    },

    async clearResume(userId) {
        await UserModel.clearResume(userId);
        return { message: "Resume cleared successfully" };
    }
}

module.exports = UserService;