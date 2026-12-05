// Support tickets. Keep /tickets/stats above /tickets/:id.
const express = require('express');
const { authenticate, authorize } = require('../../middleware/auth.middleware');
const TicketController = require('../../controllers/ticket.controller');

const router = express.Router();

// Ticketing System routes
router.get('/tickets/categories', TicketController.getCategories);
router.get('/tickets/stats', authenticate, authorize('ADMIN'), TicketController.getTicketStats);
router.post('/tickets', authenticate, TicketController.createTicket);
router.get('/tickets', authenticate, TicketController.listTickets);
router.get('/tickets/:id', authenticate, TicketController.getTicketDetails);
router.patch('/tickets/:id', authenticate, TicketController.updateTicket);
router.post('/tickets/:id/messages', authenticate, TicketController.addMessage);

module.exports = router;
