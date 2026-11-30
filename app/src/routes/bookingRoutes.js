const express = require('express');
const { authenticate } = require('../middleware/auth');
const bookingService = require('../services/bookingService');
const paymentService = require('../services/paymentService');

const router = express.Router();

router.use(authenticate);

router.post('/', async (req, res, next) => {
  try {
    const idempotencyKey = req.headers['idempotency-key'] ? String(req.headers['idempotency-key']).trim() : null;
    const result = await bookingService.reserveTickets({
      userId: req.user.user_id,
      categoryId: req.body.category_id,
      quantity: req.body.quantity,
      idempotencyKey,
      requestId: req.requestId,
    });
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
});

router.get('/', (req, res, next) => {
  try {
    const bookings = bookingService.getUserBookings(req.user.user_id);
    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

router.get('/:bookingId', (req, res, next) => {
  try {
    const booking = bookingService.getBookingById(req.params.bookingId, req.user.user_id);
    res.json({ booking });
  } catch (err) {
    next(err);
  }
});

router.post('/:bookingId/pay', async (req, res, next) => {
  try {
    const idempotencyKey = req.headers['idempotency-key'] ? String(req.headers['idempotency-key']).trim() : null;
    const result = await paymentService.processPayment({
      bookingId: req.params.bookingId,
      userId: req.user.user_id,
      amount: req.body.amount,
      idempotencyKey,
      requestId: req.requestId,
    });
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
});

router.post('/:bookingId/cancel', (req, res, next) => {
  try {
    const result = bookingService.cancelBooking({
      bookingId: req.params.bookingId,
      userId: req.user.user_id,
      requestId: req.requestId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:bookingId/tickets', (req, res, next) => {
  try {
    const tickets = bookingService.getBookingTickets(req.params.bookingId, req.user.user_id);
    res.json({ tickets });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
