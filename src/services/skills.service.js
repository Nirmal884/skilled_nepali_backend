const SkillsModel = require("../models/skills.model");

const httpError = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const cleanSkillName = (value) => {
    const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    if (!name) throw httpError(400, "Skill name is required");
    if (name.length > 100) throw httpError(400, "Skill name must be 100 characters or fewer");
    return name;
};

const SkillsService = {
    async createSkills(skillName, userId) {
        return await SkillsModel.createSkill(skillName, userId);
    },
    async getAllSkills(page, limit, search) {
        const { skills, totalSkills } = await SkillsModel.getAllSkills(Number(page), Number(limit), search);
        return { skills, totalSkills };
    },
    async getSkillByName(skillName) {
        const skill = await SkillsModel.getSkillByName(cleanSkillName(skillName));
        if (!skill) throw httpError(404, "Skill not found");
        return skill;
    },
    // Admin rename. Every user who has the skill sees the new name.
    async updateSkill(id, skillName) {
        const name = cleanSkillName(skillName);
        const current = await SkillsModel.findActiveById(id);
        if (!current) throw httpError(404, "Skill not found");
        const clash = await SkillsModel.getSkillByName(name, { includeDeleted: true });
        if (clash && clash.id !== id) {
            throw httpError(409, clash.deletedAt ? "A deleted skill already uses this name" : "Skill already exists");
        }
        return await SkillsModel.updateSkill(id, name);
    },
    async deleteSkill(id) {
        return await SkillsModel.deleteSkill(id);
    }
}

module.exports = SkillsService