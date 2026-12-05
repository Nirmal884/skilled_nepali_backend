// Testimonials, enquiries and the newsletter.
const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const TestimonialController = require('../../controllers/testimonial.controller');
const NewsLetterController = require('../../controllers/newsletter.controller');

const router = express.Router();

// testimonials section
router.post("/create-testimonial", TestimonialController.addTestimonial);
router.get("/get-all-testimonials", authenticate, authorize('ADMIN'), TestimonialController.getAllTestimonials);
router.get("/get-testimonials", TestimonialController.getApprovedTestimonials);
router.post("/update-testimonial-status/:id", authenticate, authorize('ADMIN'), TestimonialController.updateStatus);

// enquiries section
router.post("/create-enquiry", TestimonialController.addEnquiry);
router.get("/get-enquiries", authenticate, authorize('ADMIN'), TestimonialController.getEnquiries);

// news letter router
router.post('/subscribe', NewsLetterController.subscribe)

module.exports = router;
