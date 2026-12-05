// Skills: create, list, look up by name, and admin rename and delete.
const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const SkillsController = require('../../controllers/skills.controller');

const router = express.Router();

router.post("/create-skills", authenticate, SkillsController.createSkills);
router.get("/get-all-skills", authenticate, SkillsController.getAllSkills);
router.get('/skills/by-name/:skillName', authenticate, SkillsController.getSkillByName);
router.patch('/skills/:id', authenticate, authorize('ADMIN'), SkillsController.updateSkill);
router.delete('/skills/:id', authenticate, authorize('ADMIN'), SkillsController.deleteSkill);

module.exports = router;
