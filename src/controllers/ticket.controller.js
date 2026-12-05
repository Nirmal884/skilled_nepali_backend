const TicketService = require('../services/ticket.service');
const Notify = require('../services/notificationEvents');

const isAdmin = (req) => req.user?.role === 'ADMIN';
const actorNameOf = (req) => req.user?.name || req.user?.fullName || (isAdmin(req) ? 'Support Agent' : 'User');
const sameEmail = (a, b) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
// Statuses a ticket owner may set (reopen or mark resolved/closed). Everything else is admin-only.
const USER_SETTABLE_STATUSES = ['IN_PROGRESS', 'RESOLVED', 'CLOSED'];

// Loads a ticket the caller may access: admins see any ticket, users only tickets filed with their email.
// Returns null (treated as 404) otherwise, so other users' ticket ids cannot be probed.
const loadAccessibleTicket = async (req, idOrNumber, { includeInternal = false } = {}) => {
  const ticket = await TicketService.getTicketById(idOrNumber, { includeInternal: includeInternal && isAdmin(req) });
  if (!ticket) return null;
  if (isAdmin(req) || sameEmail(ticket.email, req.user?.email)) return ticket;
  return null;
};

const notFound = (res) => res.status(404).json({ success: false, statusCode: 404, message: 'Ticket not found' });

const TicketController = {
  async getCategories(req, res) {
    try {
      const categories = TicketService.getCategories();
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Ticket categories retrieved successfully',
        data: categories
      });
    } catch (error) {
      console.error('Error fetching ticket categories:', error);
      return res.status(500).json({
        success: false,
        statusCode: 500,
        message: error.message || 'Failed to retrieve ticket categories'
      });
    }
  },

  async createTicket(req, res) {
    try {
      const data = { ...req.body };
      if (!isAdmin(req)) {
        // Users always file tickets as themselves.
        data.email = req.user.email;
        data.userType = req.user.role;
        data.name = data.name || req.user.name;
      }
      const ticket = await TicketService.createTicket(data);
      if (!isAdmin(req)) await Notify.ticketCreated(ticket);
      return res.status(201).json({
        success: true,
        statusCode: 201,
        message: 'Ticket created successfully',
        data: ticket
      });
    } catch (error) {
      console.error('Error creating ticket:', error);
      const isClientError = error.message.includes('required') || error.message.includes('Invalid');
      return res.status(isClientError ? 400 : 500).json({
        success: false,
        statusCode: isClientError ? 400 : 500,
        message: error.message || 'Failed to create ticket'
      });
    }
  },

  async listTickets(req, res) {
    try {
      const query = { ...req.query };
      if (!isAdmin(req)) {
        // Non-admins only ever see their own tickets.
        query.email = req.user.email;
        delete query.scope;
      }
      const result = await TicketService.listTickets(query);
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Tickets retrieved successfully',
        data: result.tickets,
        count: result.totalCount,
        totalPages: result.totalPages,
        currentPage: result.currentPage,
        limit: result.limit
      });
    } catch (error) {
      console.error('Error listing tickets:', error);
      return res.status(500).json({
        success: false,
        statusCode: 500,
        message: error.message || 'Failed to retrieve tickets'
      });
    }
  },

  async getTicketDetails(req, res) {
    try {
      const { id } = req.params;
      const includeInternal = req.query.includeInternal === 'true' || req.query.scope === 'admin';
      // Internal notes are only ever returned to admins.
      const ticket = await loadAccessibleTicket(req, id, { includeInternal });

      if (!ticket) {
        return res.status(404).json({
          success: false,
          statusCode: 404,
          message: 'Ticket not found'
        });
      }

      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Ticket details retrieved successfully',
        data: ticket
      });
    } catch (error) {
      console.error('Error getting ticket details:', error);
      return res.status(500).json({
        success: false,
        statusCode: 500,
        message: error.message || 'Failed to retrieve ticket details'
      });
    }
  },

  async updateTicket(req, res) {
    try {
      const { id } = req.params;
      const ticket = await loadAccessibleTicket(req, id);
      if (!ticket) return notFound(res);

      // Actor comes from the session, never from the request body.
      const actorName = actorNameOf(req);
      let updates = req.body;
      if (!isAdmin(req)) {
        if (!USER_SETTABLE_STATUSES.includes(req.body.status)) {
          return res.status(403).json({
            success: false,
            statusCode: 403,
            message: 'You can only reopen, resolve or close your own ticket'
          });
        }
        updates = { status: req.body.status };
      }
      let updatedTicket = await TicketService.updateTicket(ticket.id, updates, actorName);
      // The owner hears about status changes made by support, not about their own.
      if (isAdmin(req)) await Notify.ticketStatusChanged(updatedTicket, ticket.status);
      if (!isAdmin(req)) {
        updatedTicket = await TicketService.getTicketById(ticket.id, { includeInternal: false });
      }

      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Ticket updated successfully',
        data: updatedTicket
      });
    } catch (error) {
      console.error('Error updating ticket:', error);
      const isNotFound = error.message.includes('not found');
      const isClientError = error.message.includes('Invalid');
      const statusCode = isNotFound ? 404 : isClientError ? 400 : 500;
      return res.status(statusCode).json({
        success: false,
        statusCode,
        message: error.message || 'Failed to update ticket'
      });
    }
  },

  async addMessage(req, res) {
    try {
      const { id } = req.params;
      const { message } = req.body;
      const ticket = await loadAccessibleTicket(req, id);
      if (!ticket) return notFound(res);

      // Sender identity and note visibility come from the session role, not the body.
      const admin = isAdmin(req);
      const isInternalNote = admin ? Boolean(req.body.isInternalNote) : false;
      const result = await TicketService.addMessage(ticket.id, {
        senderType: admin ? 'AGENT' : 'USER',
        senderName: actorNameOf(req),
        message,
        isInternalNote
      });
      if (!isInternalNote) await Notify.ticketReplied(ticket, { byAdmin: admin });

      return res.status(201).json({
        success: true,
        statusCode: 201,
        message: isInternalNote ? 'Internal note added' : 'Message posted successfully',
        data: result
      });
    } catch (error) {
      console.error('Error adding ticket message:', error);
      const isNotFound = error.message.includes('not found');
      const isClientError = error.message.includes('empty');
      const statusCode = isNotFound ? 404 : isClientError ? 400 : 500;
      return res.status(statusCode).json({
        success: false,
        statusCode,
        message: error.message || 'Failed to post message'
      });
    }
  },

  async getTicketStats(req, res) {
    try {
      const stats = await TicketService.getTicketStats();
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Ticket statistics retrieved successfully',
        data: stats
      });
    } catch (error) {
      console.error('Error fetching ticket stats:', error);
      return res.status(500).json({
        success: false,
        statusCode: 500,
        message: error.message || 'Failed to retrieve ticket statistics'
      });
    }
  }
};

module.exports = TicketController;
