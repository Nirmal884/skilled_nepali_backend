const crypto = require("crypto");
const prisma = require("../config/db");
const { countryOptions, gccCountryOptions } = require("../data/countryData");

const hashOtp = (otp) => crypto.createHash("sha256").update(String(otp)).digest("hex");

// Throws 404 unless the record exists, is not deleted, and (when ownerId is set) belongs to ownerId.
const assertOwnedRecord = async (delegate, id, ownerId, label) => {
    const record = await delegate.findFirst({
        where: { id, deletedAt: null, ...(ownerId ? { userId: ownerId } : {}) },
        select: { id: true }
    });
    if (!record) {
        const error = new Error(`${label} not found`);
        error.statusCode = 404;
        throw error;
    }
};

const UserModel = {
    async createUser(data) {
        const filteredData = {
            fullName: data.fullName,
            email: data.email,
            password: data.password,
            country: data.country,
            role: data.role,
            phone: data.phone,
            experience: data.experience,
            pastExperience: data.pastExperience,
            resume: data.resume,
            companyName: data.companyName,
            designation: data.designation,
            companyLogo: data.companyLogo,
            centreName: data.centreName,
            centreLogo: data.centreLogo,
        };
        if (data.jobCategoryIds) {
            const ids = Array.isArray(data.jobCategoryIds) ? data.jobCategoryIds : [data.jobCategoryIds];
            filteredData.jobCategories = { connect: ids.map(id => ({ id })) };
        }
        if (data.applicantTypeId) {
            filteredData.applicantType = { connect: { id: data.applicantTypeId } };
        }

        if (data.role === "JOBSEEKER") {
            filteredData.isAdminApproved = true;
        }

        const userData = await prisma.user.create({
            data: filteredData
        })
        return userData;
    },

    async sendOtpForPasswordChange(email) {
        const user = await prisma.user.findFirst({
            where: { email: email, deletedAt: null }
        })
        if (!user) {
            throw new Error("User not found");
        }
        const otp = crypto.randomInt(100000, 1000000).toString();
        // Only a hash of the OTP is stored; the plain value is returned for emailing.
        await prisma.user.update({
            where: {
                id: user.id
            },
            data: {
                otp: hashOtp(otp),
                otpExpiry: new Date(Date.now() + 10 * 60 * 1000)
            }
        })
        return { email: user.email, otp };
    },

    async verifyOtpForPasswordChange(email, otp) {
        const user = await prisma.user.findFirst({
            where: { email, deletedAt: null }
        })
        if (!user || !user.otp || !otp) {
            const error = new Error("Invalid OTP");
            error.statusCode = 400;
            throw error;
        }
        const expected = Buffer.from(user.otp);
        const received = Buffer.from(hashOtp(String(otp).trim()));
        if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
            const error = new Error("Invalid OTP");
            error.statusCode = 400;
            throw error;
        }
        if (!user.otpExpiry || user.otpExpiry < new Date()) {
            const error = new Error("OTP expired");
            error.statusCode = 400;
            throw error;
        }
        // OTP is single-use: clear it once verified.
        await prisma.user.update({
            where: { id: user.id },
            data: { otp: null, otpExpiry: null }
        });
        return user;
    },

    async findActiveUserById(userId) {
        return await prisma.user.findFirst({
            where: { id: userId, deletedAt: null }
        });
    },

    async changePassword(userId, password) {
        const user = await prisma.user.update({
            where: { id: userId },
            data: { password: password }
        })
        return user;
    },

    async updateLogo(userId, role, logo) {
        const data = {};
        if (role === "EMPLOYER") {
            data.companyLogo = logo;
        } else if (role === "TRAINING_CENTRE") {
            data.centreLogo = logo;
        } else if (role === "JOBSEEKER") {
            data.profilePicture = logo;
        }

        const updatedUser = await prisma.user.update({
            where: {
                id: userId
            },
            data
        })
        return updatedUser;
    },

    async updateResume(userId, resumePath) {
        return await prisma.user.update({
            where: { id: userId },
            data: { resume: resumePath }
        });
    },

    async findUserByEmail(email) {
        const userList = await prisma.user.findFirst({
            where: { email: email, deletedAt: null }
        })
        // console.log(userList, "UserList")
        return userList;
    },

    async getAllUsers(role, search, page, limit) {

        const roleCondition = role === 'ADMIN'
            ? { not: 'ADMIN' }
            : role;

        const whereClause = {
            deletedAt: null,
            role: roleCondition
        };

        if (search) {
            whereClause.OR = [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { companyName: { contains: search, mode: 'insensitive' } },
                { centreName: { contains: search, mode: 'insensitive' } },
            ];
        }

        const [users, count] = await prisma.$transaction([
            prisma.user.findMany({
                where: whereClause,
                include: {
                    // Newest first, so subscriptions[0] is the current one.
                    subscriptions: { orderBy: { createdAt: 'desc' } }
                },
                skip: page ? (page - 1) * limit : 0,
                take: limit ? limit : 10,
                orderBy: {
                    createdAt: 'desc'
                }
            }),
            prisma.user.count({ where: whereClause })
        ]);

        const cleanedUser = users?.map(({ password, ...user }) => user)
        return { users: cleanedUser, count };
    },

    async deleteUser(userId) {
        const deletedUser = await prisma.user.update({
            where: {
                id: userId
            },
            data: {
                deletedAt: new Date()
            }
        })
        return deletedUser;
    },

    async verifyPhone(phone) {
        const userList = await prisma.user.findFirst({
            where: { phone: phone, deletedAt: null }
        })
        return userList ? true : false;

    },

    async getUserProfile(userId) {
        const allCountries = [...countryOptions, ...gccCountryOptions];

        const user = await prisma.user.findUnique({
            where: {
                id: userId
            },
            include: {
                jobCategories: {
                    select: {
                        id: true,
                        categoryName: true
                    },
                },
                applicantType: {
                    select: {
                        id: true,
                        applicantTypeName: true
                    }
                },
                educations: {
                    where: {
                        deletedAt: null
                    },
                    select: {
                        id: true,
                        institution: true,
                        fieldOfStudy: true,
                        startDate: true,
                        endDate: true,
                        isCompleted: true,
                    },
                    orderBy: {
                        endDate: 'desc'
                    }
                },
                workExperiences: {
                    where: {
                        deletedAt: null
                    },
                    select: {
                        id: true,
                        title: true,
                        companyName: true,
                        startDate: true,
                        endDate: true,
                        isCurrent: true,
                        description: true
                    }
                },
                certifications: {
                    where: {
                        deletedAt: null
                    },
                    select: {
                        id: true,
                        certificationName: true,
                        issuingAuthority: true,
                        issueDate: true,
                    }
                },
                skills: {
                    select: {
                        id: true,
                        skillName: true
                    }
                },
                languages: {
                    select: {
                        id: true,
                        languageName: true
                    }
                },
                subscriptions: { orderBy: { createdAt: 'desc' } },
                companyProfile: true,
                trainingCentreProfile: true
            }
        });

        if (!user) return null;

        const certificationsCount = user.certifications?.length || 0;
        let skillBadge = null;
        if (certificationsCount >= 3) {
            skillBadge = {
                level: 3,
                name: "Gold Expert",
                color: "#ca8a04",
                description: "Completed 3 or more courses"
            };
        } else if (certificationsCount === 2) {
            skillBadge = {
                level: 2,
                name: "Silver Achiever",
                color: "#475569",
                description: "Completed 2 courses"
            };
        } else if (certificationsCount === 1) {
            skillBadge = {
                level: 1,
                name: "Bronze Starter",
                color: "#d97706",
                description: "Completed 1 course"
            };
        }

        const mappedUser = {
            ...user,
            country: allCountries.find(item => item.value === user.country)?.label || user.country,
            skillBadge
        };

        delete mappedUser.password;
        delete mappedUser.otp;
        delete mappedUser.otpExpiry;
        delete mappedUser.applicantTypeId;

        return mappedUser;
    },

    // async updateProfile(userId, data) {
    //     const updateUser = await prisma.user.update({
    //         where: {
    //             id: userId
    //         },
    //         data: {
    //             ...(data.fullName && { fullName: data.fullName }),
    //             ...(data.title && { title: data.title }),
    //             ...(data.bio && { bio: data.bio }),
    //             ...(data.email && { email: data.email }),
    //             ...(data.phone && { phone: data.phone }),
    //             ...(data.skills && {
    //                 skills: {
    //                     set: data.skills.map(skill => ({ id: skill.id }))
    //                 }
    //             })
    //         }
    //     })
    //     return updateUser;
    // },

    async updateProfile(userId, data, { isAdmin = false } = {}) {
        const updateData = {};

        // General fields
        if (data.fullName !== undefined) updateData.fullName = data.fullName;
        if (data.name !== undefined) updateData.fullName = data.name;
        if (data.title !== undefined) updateData.title = data.title;
        if (data.bio !== undefined) updateData.bio = data.bio;
        if (data.email !== undefined) updateData.email = data.email;
        if (data.phone !== undefined) updateData.phone = data.phone;
        if (data.pastExperience !== undefined) updateData.pastExperience = data.pastExperience;
        if (data.resume !== undefined) updateData.resume = data.resume;
        if (data.profilePicture !== undefined) updateData.profilePicture = data.profilePicture;

        // Employer & Training Centre specific fields
        if (data.companyName !== undefined) updateData.companyName = data.companyName;
        if (data.designation !== undefined) updateData.designation = data.designation;
        if (data.companyLogo !== undefined) updateData.companyLogo = data.companyLogo;
        if (data.centreName !== undefined) updateData.centreName = data.centreName;
        if (data.centreLogo !== undefined) updateData.centreLogo = data.centreLogo;
        // Verification fields are admin-only. Users upload documents via /upload-business-document.
        if (isAdmin && data.businessDocument !== undefined) updateData.businessDocument = data.businessDocument;
        if (isAdmin && data.verificationStatus !== undefined) updateData.verificationStatus = data.verificationStatus;

        // Parse country safely
        const allCountries = [...countryOptions, ...gccCountryOptions];
        if (data.country !== undefined && data.country !== null && data.country !== '') {
            let parsedCountry = parseInt(data.country, 10);
            if (isNaN(parsedCountry)) {
                // If it is a string label (e.g. "Nepal"), look up the numeric value
                const foundCountry = allCountries.find(
                    item => item.label.toLowerCase() === String(data.country).toLowerCase()
                );
                if (foundCountry) {
                    parsedCountry = foundCountry.value;
                }
            }
            if (!isNaN(parsedCountry)) {
                updateData.country = parsedCountry;
            }
        }

        // Parse experience safely
        if (data.experience !== undefined) {
            if (data.experience === null || data.experience === '') {
                updateData.experience = null;
            } else {
                const parsedExperience = parseFloat(data.experience);
                if (!isNaN(parsedExperience)) {
                    updateData.experience = parsedExperience;
                }
            }
        }

        // Parse jobCategories safely
        if (data.jobCategories !== undefined) {
            const categories = Array.isArray(data.jobCategories) ? data.jobCategories : [];
            const ids = categories.map(cat => (typeof cat === 'object' && cat ? cat.id : cat)).filter(Boolean);
            updateData.jobCategories = { set: ids.map(id => ({ id })) };
        } else if (data.jobCategoryIds !== undefined) {
            const ids = Array.isArray(data.jobCategoryIds) ? data.jobCategoryIds : (data.jobCategoryIds ? [data.jobCategoryIds] : []);
            updateData.jobCategories = { set: ids.map(id => ({ id })) };
        }

        // Parse applicantType safely
        if (data.applicantTypeId !== undefined) {
            if (data.applicantTypeId) {
                updateData.applicantType = { connect: { id: data.applicantTypeId } };
            } else {
                updateData.applicantType = { disconnect: true };
            }
        }

        // Parse skills safely
        let skillsArray = null;
        if (data.skills) {
            if (Array.isArray(data.skills)) {
                skillsArray = data.skills;
            } else if (typeof data.skills === 'string') {
                try {
                    skillsArray = JSON.parse(data.skills);
                } catch (e) {
                    skillsArray = data.skills.split(',').map(s => s.trim()).filter(Boolean);
                }
            }
        }

        if (skillsArray && Array.isArray(skillsArray)) {
            const skillsToConnect = [];
            for (const skill of skillsArray) {
                const skillStr = typeof skill === 'object' && skill ? skill.skillName : skill;
                if (!skillStr) continue;

                let existing = await prisma.skill.findFirst({
                    where: {
                        skillName: {
                            equals: skillStr,
                            mode: "insensitive"
                        }
                    }
                });

                if (!existing) {
                    existing = await prisma.skill.create({
                        data: { skillName: skillStr }
                    });
                }
                skillsToConnect.push({ id: existing.id });
            }
            updateData.skills = { set: skillsToConnect };
        }

        let languagesArray = data.languages;
        if (typeof data.languages === 'string') {
            try {
                languagesArray = JSON.parse(data.languages);
            } catch (e) {
                languagesArray = data.languages.split(',').map(s => s.trim()).filter(Boolean);
            }
        }

        if (languagesArray && Array.isArray(languagesArray)) {
            const languagesToConnect = [];
            for (const lang of languagesArray) {
                const langStr = typeof lang === 'object' && lang ? (lang.languageName || lang.label || lang.name || lang.value) : lang;
                if (!langStr || typeof langStr !== 'string') continue;
                const trimmed = langStr.trim();
                if (!trimmed) continue;

                let existing = await prisma.language.findFirst({
                    where: {
                        languageName: {
                            equals: trimmed,
                            mode: "insensitive"
                        }
                    }
                });

                if (!existing) {
                    existing = await prisma.language.create({
                        data: { languageName: trimmed }
                    });
                }
                languagesToConnect.push({ id: existing.id });
            }
            updateData.languages = { set: languagesToConnect };
        }

        const existingUser = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, role: true }
        });

        if (existingUser?.role === 'TRAINING_CENTRE') {
            const tcProfileData = {};
            if (data.centreName !== undefined) tcProfileData.centreName = data.centreName;
            if (data.tagline !== undefined) tcProfileData.tagline = data.tagline;
            if (data.centreType !== undefined) tcProfileData.centreType = data.centreType;
            if (data.registrationNumber !== undefined) tcProfileData.registrationNumber = data.registrationNumber;
            if (data.affiliationNumber !== undefined) tcProfileData.affiliationNumber = data.affiliationNumber;
            if (data.establishedYear !== undefined) {
                tcProfileData.establishedYear = data.establishedYear ? parseInt(data.establishedYear, 10) : null;
            }
            if (data.contactPerson !== undefined) tcProfileData.contactPerson = data.contactPerson;
            if (data.contactDesignation !== undefined) tcProfileData.contactDesignation = data.contactDesignation;
            if (data.primaryPhone !== undefined) tcProfileData.primaryPhone = data.primaryPhone;
            if (data.alternativePhone !== undefined) tcProfileData.alternativePhone = data.alternativePhone;
            if (data.officialEmail !== undefined) tcProfileData.officialEmail = data.officialEmail;
            if (data.website !== undefined) tcProfileData.website = data.website;
            if (data.facebookUrl !== undefined) tcProfileData.facebookUrl = data.facebookUrl;
            if (data.linkedinUrl !== undefined) tcProfileData.linkedinUrl = data.linkedinUrl;
            if (data.youtubeUrl !== undefined) tcProfileData.youtubeUrl = data.youtubeUrl;
            if (data.address !== undefined) tcProfileData.address = data.address;
            if (data.city !== undefined) tcProfileData.city = data.city;
            if (data.district !== undefined) tcProfileData.district = data.district;
            if (data.province !== undefined) tcProfileData.province = data.province;
            if (data.postalCode !== undefined) tcProfileData.postalCode = data.postalCode;
            if (data.about !== undefined) tcProfileData.about = data.about;
            if (data.operatingHours !== undefined) tcProfileData.operatingHours = data.operatingHours;
            if (data.facilities !== undefined) {
                tcProfileData.facilities = Array.isArray(data.facilities) ? data.facilities : (typeof data.facilities === 'string' ? data.facilities.split(',').map(s => s.trim()).filter(Boolean) : []);
            }
            if (data.specializations !== undefined) {
                tcProfileData.specializations = Array.isArray(data.specializations) ? data.specializations : (typeof data.specializations === 'string' ? data.specializations.split(',').map(s => s.trim()).filter(Boolean) : []);
            }
            if (data.centreLogo !== undefined) tcProfileData.centreLogo = data.centreLogo;
            if (data.coverImage !== undefined) tcProfileData.coverImage = data.coverImage;

            if (data.latitude !== undefined) {
                if (data.latitude === null || data.latitude === '') {
                    tcProfileData.latitude = null;
                } else {
                    const parsedLat = parseFloat(data.latitude);
                    if (!isNaN(parsedLat)) tcProfileData.latitude = parsedLat;
                }
            }

            if (data.longitude !== undefined) {
                if (data.longitude === null || data.longitude === '') {
                    tcProfileData.longitude = null;
                } else {
                    const parsedLng = parseFloat(data.longitude);
                    if (!isNaN(parsedLng)) tcProfileData.longitude = parsedLng;
                }
            }

            if (Object.keys(tcProfileData).length > 0) {
                await prisma.trainingCentreProfile.upsert({
                    where: { userId: userId },
                    update: tcProfileData,
                    create: {
                        userId: userId,
                        ...tcProfileData
                    }
                });
            }
        } else {
            // Upsert nested CompanyProfile
            if (data.address !== undefined || data.about !== undefined || data.website !== undefined || data.latitude !== undefined || data.longitude !== undefined) {
                const companyProfileData = {
                    ...(data.address !== undefined && { address: data.address }),
                    ...(data.about !== undefined && { about: data.about }),
                    ...(data.website !== undefined && { website: data.website }),
                };

                if (data.latitude !== undefined) {
                    if (data.latitude === null || data.latitude === '') {
                        companyProfileData.latitude = null;
                    } else {
                        const parsedLat = parseFloat(data.latitude);
                        if (!isNaN(parsedLat)) {
                            companyProfileData.latitude = parsedLat;
                        }
                    }
                }

                if (data.longitude !== undefined) {
                    if (data.longitude === null || data.longitude === '') {
                        companyProfileData.longitude = null;
                    } else {
                        const parsedLng = parseFloat(data.longitude);
                        if (!isNaN(parsedLng)) {
                            companyProfileData.longitude = parsedLng;
                        }
                    }
                }

                await prisma.companyProfile.upsert({
                    where: { userId: userId },
                    update: companyProfileData,
                    create: {
                        userId: userId,
                        address: data.address || "",
                        about: data.about || "",
                        website: data.website || "",
                        latitude: companyProfileData.latitude,
                        longitude: companyProfileData.longitude,
                    }
                });
            }
        }

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: updateData
        });

        return updatedUser;
    },

    async createOrUpdateExperience(userId, data, ownerId = null) {
        const { id, title, companyName, startDate, endDate, isCurrent, description } = data;
        if (id) {
            await assertOwnedRecord(prisma.workExperience, id, ownerId, "Experience");
            const updatedExperience = await prisma.workExperience.update({
                where: {
                    id: id
                },
                data: {
                    title: title,
                    companyName: companyName,
                    startDate: startDate ? new Date(startDate) : undefined,
                    endDate: endDate ? new Date(endDate) : null,
                    isCurrent: isCurrent,
                    description: description
                }
            })
            return updatedExperience;
        } else {
            const createdExperience = await prisma.workExperience.create({
                data: {
                    userId: userId,
                    title: title,
                    companyName: companyName,
                    startDate: startDate ? new Date(startDate) : undefined,
                    endDate: endDate ? new Date(endDate) : null,
                    isCurrent: isCurrent,
                    description: description
                }
            })
            return createdExperience;
        }
    },

    async deleteExperience(experienceId, ownerId = null) {
        await assertOwnedRecord(prisma.workExperience, experienceId, ownerId, "Experience");
        const deletedExperience = await prisma.workExperience.update({
            where: {
                id: experienceId
            },
            data: {
                deletedAt: new Date()
            }
        })
        return deletedExperience;
    },

    async createOrUpdateEducation(userId, data, ownerId = null) {
        const { id, fieldOfStudy, institution, startDate, endDate, isCompleted } = data;
        if (id) {
            await assertOwnedRecord(prisma.education, id, ownerId, "Education");
            const updateEducation = await prisma.education.update({
                where: {
                    id: id
                },
                data: {
                    fieldOfStudy: fieldOfStudy,
                    institution: institution,
                    startDate: startDate ? new Date(startDate) : undefined,
                    endDate: endDate ? new Date(endDate) : null,
                    isCompleted: isCompleted
                }
            })
            return updateEducation;
        } else {
            const createEducation = await prisma.education.create({
                data: {
                    userId: userId,
                    fieldOfStudy: fieldOfStudy,
                    institution: institution,
                    startDate: startDate ? new Date(startDate) : undefined,
                    endDate: endDate ? new Date(endDate) : null,
                    isCompleted: isCompleted
                }
            })
            return createEducation;
        }
    },

    async deleteEducation(educationId, ownerId = null) {
        await assertOwnedRecord(prisma.education, educationId, ownerId, "Education");
        const deletedEducation = await prisma.education.update({
            where: {
                id: educationId
            },
            data: {
                deletedAt: new Date()
            }
        })
        return deletedEducation;
    },

    async createOrUpdateCertification(userId, data, ownerId = null) {
        const { id, certificationName, issuingAuthority, issueDate } = data;
        if (id) {
            await assertOwnedRecord(prisma.certifications, id, ownerId, "Certification");
            const updateCertification = await prisma.certifications.update({
                where: {
                    id: id
                },
                data: {
                    certificationName: certificationName,
                    issuingAuthority: issuingAuthority,
                    issueDate: issueDate ? new Date(issueDate) : undefined
                }
            })
            return updateCertification;
        } else {
            const createCertification = await prisma.certifications.create({
                data: {
                    userId: userId,
                    certificationName: certificationName,
                    issuingAuthority: issuingAuthority,
                    issueDate: issueDate ? new Date(issueDate) : undefined
                }
            })
            return createCertification;
        }
    },

    async deleteCertification(certificationId, ownerId = null) {
        await assertOwnedRecord(prisma.certifications, certificationId, ownerId, "Certification");
        const deletedCertification = await prisma.certifications.update({
            where: {
                id: certificationId
            },
            data: {
                deletedAt: new Date()
            }
        })
        return deletedCertification;
    },

    async listAllUsersForDropdown(page, limit, role, includeId = false) {
        return await prisma.$transaction(async (prisma) => {
            const users = await prisma.user.findMany({
                where: { deletedAt: null, role: role },
                skip: page && limit ? (page - 1) * limit : 0,
                take: page && limit ? limit : undefined,
                select: {
                    id: includeId,
                    centreName: true,
                }
            });
            const count = await prisma.user.count({
                where: { deletedAt: null, role: role },
            });
            return { users, count };
        });
    },

    async updateVerificationDocument(userId, docUrl) {
        return await prisma.user.update({
            where: { id: userId },
            data: {
                businessDocument: docUrl,
                verificationStatus: "PENDING"
            }
        });
    },

    async adminVerifyUser(userId, updateData) {
        return await prisma.user.update({
            where: { id: userId },
            data: updateData
        });
    },

    async clearResume(userId) {
        return await prisma.$transaction([
            prisma.workExperience.deleteMany({ where: { userId } }),
            prisma.education.deleteMany({ where: { userId } }),
            prisma.certifications.deleteMany({ where: { userId } }),
            prisma.user.update({
                where: { id: userId },
                data: {
                    title: '',
                    bio: '',
                    phone: '',
                    skills: { set: [] },
                    languages: { set: [] }
                }
            })
        ]);
    }
}
module.exports = UserModel;