const UserService = require("../services/user.service");
const TokenService = require("../services/token.service");
const EmailVerification = require("../services/emailVerification.service");

// Non-admins may only act on their own account; the :id in the URL is ignored for them.
const resolveTargetUserId = (req) => {
    if (req.user?.role === 'ADMIN' && req.params.id) return req.params.id;
    return req.user.id;
};

// Admins may manage any user's records; everyone else is limited to their own.
const ownerScope = (req) => (req.user?.role === 'ADMIN' ? null : req.user.id);

const UserController = {
    async createUser(req, res) {
        try {
            const data = req.body;
            const files = req.files;
            const { userData, message } = await UserService.createUser(data, files);
            return res.status(201).json({ success: true, statusCode: 201, message: message, data: userData });
        } catch (error) {
            if (error.statusCode) {
                return res.status(error.statusCode).json({ success: false, statusCode: error.statusCode, message: error.message });
            }
            console.error('Error creating user:', error);
            return res.status(500).json({ success: false, statusCode: 500, message: 'Internal server error' });
        }
    },

    async login(req, res) {
        try {
            const { email, password } = req.body;
            const userAgent = req.headers['user-agent'] || '';
            const ipAddress = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';

            const {
                message,
                token,
                rawRefreshToken,
                accessCookieOptions,
                refreshCookieOptions,
                user
            } = await UserService.login(email, password, { userAgent, ipAddress });

            res.cookie('token', token, accessCookieOptions);
            if (rawRefreshToken) {
                res.cookie('refreshToken', rawRefreshToken, refreshCookieOptions);
            }

            return res.status(200).json({ success: true, statusCode: 200, message: message, data: { user } });
        } catch (error) {
            const statusCode = error.statusCode || 500;
            if (statusCode === 500) console.error('Error logging in:', error);
            return res.status(statusCode).json({
                success: false,
                statusCode,
                ...(error.code ? { code: error.code } : {}),
                message: statusCode === 500 ? 'Internal server error' : error.message
            });
        }
    },

    // POST /verify-email { token }: the link from the confirmation email.
    async verifyEmail(req, res) {
        try {
            const { email } = await EmailVerification.verify(req.body?.token);
            return res.status(200).json({ success: true, statusCode: 200, message: "Your email is confirmed. You can sign in now.", data: { email } });
        } catch (error) {
            const statusCode = error.statusCode || 500;
            if (statusCode === 500) console.error('Error verifying email:', error);
            return res.status(statusCode).json({
                success: false,
                statusCode,
                ...(error.code ? { code: error.code } : {}),
                message: statusCode === 500 ? 'Internal server error' : error.message
            });
        }
    },

    // POST /resend-verification-email { email }
    async resendVerificationEmail(req, res) {
        try {
            const { message } = await EmailVerification.resend(req.body?.email);
            return res.status(200).json({ success: true, statusCode: 200, message });
        } catch (error) {
            const statusCode = error.statusCode || 500;
            if (statusCode === 500) console.error('Error resending verification email:', error);
            return res.status(statusCode).json({ success: false, statusCode, message: statusCode === 500 ? 'Internal server error' : error.message });
        }
    },

    async logout(req, res) {
        try {
            const rawRefreshToken = req.cookies.refreshToken;
            if (rawRefreshToken) {
                await TokenService.revokeRefreshToken(rawRefreshToken);
            }
        } catch (error) {
            console.error('Error revoking refresh token on logout:', error);
        }

        res.clearCookie('token', { path: '/' });
        res.clearCookie('refreshToken', { path: '/api/v1/refresh-token' });
        return res.status(200).json({ success: true, statusCode: 200, message: "Successfully logged out" });
    },

    async sendOtpForPasswordChange(req, res) {
        try {
            const { email } = req.body;
            const { message } = await UserService.sendOtpForPasswordChange(email);
            return res.status(200).json({ success: true, statusCode: 200, message: message });
        } catch (error) {
            console.error('Error sending OTP for password change:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async verifyOtpForPasswordChange(req, res) {
        try {
            const { email, otp } = req.body;
            const { resetToken, message } = await UserService.verifyOtpForPasswordChange(email, otp);
            return res.status(200).json({ success: true, statusCode: 200, message: message, data: { resetToken } });
        } catch (error) {
            console.error('Error verifying OTP for password change:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async changePassword(req, res) {
        try {
            const { resetToken, password } = req.body;
            const { message } = await UserService.changePassword(resetToken, password);
            return res.status(200).json({ success: true, statusCode: 200, message: message });
        } catch (error) {
            console.error('Error changing password:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async updateResume(req, res) {
        try {
            const userId = req.user.id;
            const files = req.files;
            const { updatedUser, message } = await UserService.updateResume(userId, files)
            return res.status(200).json({
                success: true,
                // data: updatedUser,
                message: message
            })
        } catch (error) {
            console.error("Error:", error)
            return res.status(500).json({
                success: false,
                message: error?.message || "Internal server error"
            })
        }
    },

    async getAllUsers(req, res) {
        try {
            const { role, search, page, limit } = req.query;
            const { users, count, message } = await UserService.getAllUsers(role, search, page, limit);
            return res.status(200).json({ success: true, statusCode: 200, message: message, data: { users, count } });
        } catch (error) {
            console.error('Error fetching users:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async deleteUser(req, res) {
        try {
            const { id: userId } = req.params;
            const { deletedUser, message } = await UserService.deleteUser(userId);
            return res.status(200).json({ success: true, statusCode: 200, message: message, data: deletedUser });
        } catch (error) {
            console.error('Error deleting user:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async updateLogo(req, res) {
        try {
            const { id: userId, role } = req.user;
            const files = req.files;
            const { updatedUser, message } = await UserService.updateLogo(userId, role, files);
            return res.status(200).json({ success: true, statusCode: 200, message: message, data: updatedUser });
        } catch (error) {
            console.error('Error updating logo:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async getMe(req, res) {
        try {
            const userData = req.user;
            const result = await UserService.getUserProfile(userData.id);
            if (result && result.user) {
                result.user.isImpersonated = !!userData.isImpersonated;
                result.user.impersonatedBy = userData.impersonatedBy || null;
            }
            return res.status(200).json({ success: true, statusCode: 200, data: result });
        } catch (error) {
            console.error('Error fetching user:', error);
            return res.status(500).json({ success: false, statusCode: 500, message: 'Internal server error' });
        }
    },

    async refreshToken(req, res) {
        try {
            const rawRefreshToken = req.cookies.refreshToken;
            if (!rawRefreshToken) {
                return res.status(401).json({
                    success: false,
                    statusCode: 401,
                    code: 'REFRESH_TOKEN_REQUIRED',
                    message: 'Refresh token is required'
                });
            }

            const userAgent = req.headers['user-agent'] || '';
            const ipAddress = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';

            const {
                accessToken,
                rawRefreshToken: newRefreshToken,
                accessCookieOptions,
                refreshCookieOptions
            } = await TokenService.rotateRefreshToken(rawRefreshToken, { userAgent, ipAddress });

            res.cookie('token', accessToken, accessCookieOptions);
            res.cookie('refreshToken', newRefreshToken, refreshCookieOptions);

            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: 'Token refreshed successfully'
            });
        } catch (error) {
            console.error('Error refreshing token:', error.message);
            // Clear cookies on refresh failure so frontend doesn't repeatedly call refresh
            res.clearCookie('token', { path: '/' });
            res.clearCookie('refreshToken', { path: '/api/v1/refresh-token' });

            const statusCode = error.statusCode || 401;
            return res.status(statusCode).json({
                success: false,
                statusCode,
                code: error.code || 'REFRESH_FAILED',
                message: error.message
            });
        }
    },

    async verifyPhone(req, res) {
        try {
            const { phone } = req.body;
            const { message, user } = await UserService.verifyPhone(phone);
            return res.status(200).json({ success: true, statusCode: 201, message: message, data: user });
        } catch (error) {
            console.error('Error verifying phone:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async getUserProfile(req, res) {
        try {
            const { id: userId } = req.params;
            const canView = await UserService.canViewProfile(req.user, userId);
            if (!canView) {
                return res.status(403).json({
                    success: false,
                    statusCode: 403,
                    message: "Forbidden: you cannot view this profile"
                });
            }
            const { user, message } = await UserService.getUserProfile(userId);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: user
            });
        } catch (error) {
            console.error('Error fetching user profile:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async updateProfile(req, res) {
        try {
            const userId = resolveTargetUserId(req);
            const data = req.body;
            const { updatedUser, message } = await UserService.updateProfile(userId, data, { isAdmin: req.user.role === 'ADMIN' });
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: updatedUser
            });
        } catch (error) {
            console.error('Error updating profile:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async createOrUpdateExperience(req, res) {
        try {
            const userId = resolveTargetUserId(req);
            const data = req.body;
            const { experience, message } = await UserService.createOrUpdateExperience(userId, data, ownerScope(req));
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: experience
            });
        } catch (error) {
            console.error('Error creating or updating experience:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async deleteExperience(req, res) {
        try {
            const { id: experienceId } = req.params;
            const { deletedExperience, message } = await UserService.deleteExperience(experienceId, ownerScope(req));
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: deletedExperience
            });
        } catch (error) {
            console.error('Error deleting experience:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async createOrUpdateEducation(req, res) {
        try {
            const userId = resolveTargetUserId(req);
            const data = req.body;
            const { education, message } = await UserService.createOrUpdateEducation(userId, data, ownerScope(req));
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: education
            });
        } catch (error) {
            console.error('Error creating or updating education:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async deleteEducation(req, res) {
        try {
            const { id: educationId } = req.params;
            const { deletedEducation, message } = await UserService.deleteEducation(educationId, ownerScope(req));
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: deletedEducation
            });
        } catch (error) {
            console.error('Error deleting education:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async createOrUpdateCertification(req, res) {
        try {
            const userId = resolveTargetUserId(req);
            const data = req.body;
            const { certification, message } = await UserService.createOrUpdateCertification(userId, data, ownerScope(req));
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: certification
            });
        } catch (error) {
            console.error('Error creating or updating certification:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async deleteCertification(req, res) {
        try {
            const { id: certificationId } = req.params;
            const { deletedCertification, message } = await UserService.deleteCertification(certificationId, ownerScope(req));
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: deletedCertification
            });
        } catch (error) {
            console.error('Error deleting certification:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async listAllUsersForDropdown(req, res) {
        try {
            const { page } = req.query;
            const isAdmin = req.user?.role === 'ADMIN';
            // Public callers may only list training centre names (no ids).
            const role = isAdmin ? req.query.role : 'TRAINING_CENTRE';
            const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
            const { users, count, message } = await UserService.listAllUsersForDropdown(Number(page) || 1, limit, role, isAdmin);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message,
                data: { users, count }
            });
        } catch (error) {
            console.error('Error fetching users for dropdown:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async uploadBusinessDocument(req, res) {
        try {
            const { id: userId } = req.user;
            const files = req.files;
            const { cleanedResponse, message } = await UserService.uploadBusinessDocument(userId, files);
            return res.status(200).json({ success: true, statusCode: 200, message: message, data: cleanedResponse });
        } catch (error) {
            console.error('Error uploading business document:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({ success: false, statusCode: statusCode, message: error.message });
        }
    },

    async adminVerifyUser(req, res) {
        try {
            const { id } = req.params;
            const { isAdminApproved, verificationStatus } = req.body;
            const updatedUser = await UserService.adminVerifyUser(id, { isAdminApproved, verificationStatus });
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: "User verification status updated successfully",
                data: updatedUser
            });
        } catch (error) {
            console.error('Error in adminVerifyUser:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    },

    async clearResume(req, res) {
        try {
            const { id: userId } = req.user;
            const { message } = await UserService.clearResume(userId);
            return res.status(200).json({
                success: true,
                statusCode: 200,
                message: message
            });
        } catch (error) {
            console.error('Error clearing resume:', error);
            const statusCode = error.statusCode || 500;
            return res.status(statusCode).json({
                success: false,
                statusCode: statusCode,
                message: error.message
            });
        }
    }
}

module.exports = UserController;