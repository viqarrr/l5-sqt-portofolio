const crypto = require('crypto');
const config = require('../config');
const { getDb } = require('../db/database');
const { writeLog } = require('../middleware/logger');

function hashRequestPayload(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function validateQuantity(quantity) {
  if (quantity === undefined || quantity === null || typeof quantity !== 'number' || !Number.isInteger(quantity)) {
    const err = new Error('Quantity must be an integer between 1 and 4.');
    err.statusCode = 400;
    err.code = 'INVALID_QUANTITY';
    throw err;
  }
  if (quantity < 1 || quantity > 4) {
    const err = new Error('Quantity must be between 1 and 4 tickets per booking (BR-04).');
    err.statusCode = 400;
    err.code = 'QUANTITY_OUT_OF_RANGE';
    throw err;
  }
}

async function reserveTickets({ userId, categoryId, quantity, idempotencyKey, requestId }) {
  if (!categoryId || typeof categoryId !== 'string') {
    const err = new Error('category_id is required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  validateQuantity(quantity);

  const db = getDb();
  const reqHash = hashRequestPayload({ category_id: categoryId, quantity });

  if (config.concurrencyMode === 'unsafe') {
    return reserveUnsafe({ db, userId, categoryId, quantity, idempotencyKey, reqHash, requestId });
  }
  return reserveSafe({ db, userId, categoryId, quantity, idempotencyKey, reqHash, requestId });
}

function reserveSafe({ db, userId, categoryId, quantity, idempotencyKey, reqHash, requestId }) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    if (idempotencyKey) {
      const existing = db.prepare(
        'SELECT request_hash, response_status, response_body FROM bookings WHERE user_id = ? AND idempotency_key = ?'
      ).get(userId, idempotencyKey);
      if (existing) {
        if (existing.request_hash !== reqHash) {
          db.exec('ROLLBACK;');
          const err = new Error('Idempotency-Key reused with different request payload.');
          err.statusCode = 409;
          err.code = 'IDEMPOTENCY_CONFLICT';
          throw err;
        }
        db.exec('COMMIT;');
        return {
          statusCode: existing.response_status || 201,
          body: JSON.parse(existing.response_body),
          idempotentReplay: true,
        };
      }
    }

    const cat = db.prepare('SELECT category_id, price, total_quantity, reserved_quantity, sold_quantity FROM ticket_categories WHERE category_id = ?').get(categoryId);
    if (!cat) {
      db.exec('ROLLBACK;');
      const err = new Error('Ticket category not found.');
      err.statusCode = 404;
      err.code = 'CATEGORY_NOT_FOUND';
      throw err;
    }

    const existingPending = db.prepare(
      "SELECT booking_id FROM bookings WHERE user_id = ? AND category_id = ? AND status = 'PENDING_PAYMENT'"
    ).get(userId, categoryId);
    if (existingPending) {
      db.exec('ROLLBACK;');
      const err = new Error('User already has a pending booking for this category (BR-13).');
      err.statusCode = 409;
      err.code = 'PENDING_BOOKING_EXISTS';
      throw err;
    }

    const updateRes = db.prepare(`
      UPDATE ticket_categories
      SET reserved_quantity = reserved_quantity + ?
      WHERE category_id = ?
        AND (total_quantity - reserved_quantity - sold_quantity) >= ?
    `).run(quantity, categoryId, quantity);

    if (updateRes.changes === 0) {
      db.exec('ROLLBACK;');
      const err = new Error('Insufficient inventory available for requested quantity.');
      err.statusCode = 409;
      err.code = 'INSUFFICIENT_INVENTORY';
      throw err;
    }

    const bookingId = `BKG-${crypto.randomUUID()}`;
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + config.holdDurationSeconds * 1000).toISOString();
    const responseBody = {
      booking_id: bookingId,
      user_id: userId,
      category_id: categoryId,
      quantity,
      total_amount: cat.price * quantity,
      status: 'PENDING_PAYMENT',
      created_at: createdAt,
      expires_at: expiresAt,
    };

    db.prepare(`
      INSERT INTO bookings (booking_id, user_id, category_id, quantity, status, idempotency_key, request_hash, response_status, response_body, created_at, expires_at, updated_at)
      VALUES (?, ?, ?, ?, 'PENDING_PAYMENT', ?, ?, 201, ?, ?, ?, ?)
    `).run(bookingId, userId, categoryId, quantity, idempotencyKey || null, reqHash, JSON.stringify(responseBody), createdAt, expiresAt, createdAt);

    db.prepare(`
      INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
      VALUES ('BOOKING', ?, NULL, 'PENDING_PAYMENT', ?, 'RESERVATION_CREATED', ?)
    `).run(bookingId, userId, createdAt);

    db.exec('COMMIT;');

    writeLog({
      type: 'RESERVATION',
      request_id: requestId,
      mode: 'safe',
      user_id: userId,
      booking_id: bookingId,
      category_id: categoryId,
      quantity,
      status: 'PENDING_PAYMENT',
    });

    return { statusCode: 201, body: responseBody, idempotentReplay: false };
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* already rolled back */ }
    throw err;
  }
}

async function reserveUnsafe({ db, userId, categoryId, quantity, idempotencyKey, reqHash, requestId }) {
  const cat = db.prepare('SELECT category_id, price, total_quantity, reserved_quantity, sold_quantity FROM ticket_categories WHERE category_id = ?').get(categoryId);
  if (!cat) {
    const err = new Error('Ticket category not found.');
    err.statusCode = 404;
    err.code = 'CATEGORY_NOT_FOUND';
    throw err;
  }
  const available = cat.total_quantity - cat.reserved_quantity - cat.sold_quantity;
  if (available < quantity) {
    const err = new Error('Insufficient inventory available for requested quantity.');
    err.statusCode = 409;
    err.code = 'INSUFFICIENT_INVENTORY';
    throw err;
  }

  // Intentional async gap in unsafe mode to expose TOCTOU race conditions (OI-13 / PR-01)
  await new Promise((resolve) => setTimeout(resolve, 25));

  const bookingId = `BKG-${crypto.randomUUID()}`;
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + config.holdDurationSeconds * 1000).toISOString();
  const responseBody = {
    booking_id: bookingId,
    user_id: userId,
    category_id: categoryId,
    quantity,
    total_amount: cat.price * quantity,
    status: 'PENDING_PAYMENT',
    created_at: createdAt,
    expires_at: expiresAt,
  };

  db.prepare('UPDATE ticket_categories SET reserved_quantity = reserved_quantity + ? WHERE category_id = ?').run(quantity, categoryId);
  db.prepare(`
    INSERT INTO bookings (booking_id, user_id, category_id, quantity, status, idempotency_key, request_hash, response_status, response_body, created_at, expires_at, updated_at)
    VALUES (?, ?, ?, ?, 'PENDING_PAYMENT', ?, ?, 201, ?, ?, ?, ?)
  `).run(bookingId, userId, categoryId, quantity, idempotencyKey || null, reqHash, JSON.stringify(responseBody), createdAt, expiresAt, createdAt);

  writeLog({
    type: 'RESERVATION',
    request_id: requestId,
    mode: 'unsafe',
    user_id: userId,
    booking_id: bookingId,
    category_id: categoryId,
    quantity,
    status: 'PENDING_PAYMENT',
  });

  return { statusCode: 201, body: responseBody, idempotentReplay: false };
}

function cancelBooking({ bookingId, userId, requestId }) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const booking = db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(bookingId);
    if (!booking) {
      db.exec('ROLLBACK;');
      const err = new Error('Booking not found.');
      err.statusCode = 404;
      err.code = 'BOOKING_NOT_FOUND';
      throw err;
    }
    if (booking.user_id !== userId) {
      db.exec('ROLLBACK;');
      const err = new Error('You do not have permission to cancel this booking.');
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }
    if (booking.status !== 'PENDING_PAYMENT') {
      db.exec('ROLLBACK;');
      const err = new Error(`Cannot cancel booking in final status ${booking.status}.`);
      err.statusCode = 409;
      err.code = 'INVALID_BOOKING_STATE';
      throw err;
    }

    const now = new Date().toISOString();
    const upd = db.prepare(`
      UPDATE bookings SET status = 'CANCELLED', updated_at = ?
      WHERE booking_id = ? AND status = 'PENDING_PAYMENT'
    `).run(now, bookingId);

    if (upd.changes === 0) {
      db.exec('ROLLBACK;');
      const err = new Error('Booking state changed concurrently.');
      err.statusCode = 409;
      err.code = 'INVALID_BOOKING_STATE';
      throw err;
    }

    db.prepare('UPDATE ticket_categories SET reserved_quantity = reserved_quantity - ? WHERE category_id = ?').run(
      booking.quantity,
      booking.category_id
    );

    db.prepare(`
      INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
      VALUES ('BOOKING', ?, 'PENDING_PAYMENT', 'CANCELLED', ?, 'USER_CANCELLED', ?)
    `).run(bookingId, userId, now);

    db.exec('COMMIT;');

    writeLog({
      type: 'BOOKING_CANCELLED',
      request_id: requestId,
      user_id: userId,
      booking_id: bookingId,
      quantity_released: booking.quantity,
    });

    return {
      booking_id: bookingId,
      status: 'CANCELLED',
      updated_at: now,
    };
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }
}

function getUserBookings(userId) {
  const db = getDb();
  return db.prepare(`
    SELECT b.booking_id, b.user_id, b.category_id, tc.name AS category_name, tc.price,
           e.event_id, e.name AS event_name, b.quantity, (b.quantity * tc.price) AS total_amount,
           b.status, b.created_at, b.expires_at, b.updated_at
    FROM bookings b
    JOIN ticket_categories tc ON tc.category_id = b.category_id
    JOIN events e ON e.event_id = tc.event_id
    WHERE b.user_id = ?
    ORDER BY b.created_at DESC
  `).all(userId);
}

function getBookingById(bookingId, userId) {
  const db = getDb();
  const booking = db.prepare(`
    SELECT b.booking_id, b.user_id, b.category_id, tc.name AS category_name, tc.price,
           e.event_id, e.name AS event_name, b.quantity, (b.quantity * tc.price) AS total_amount,
           b.status, b.created_at, b.expires_at, b.updated_at
    FROM bookings b
    JOIN ticket_categories tc ON tc.category_id = b.category_id
    JOIN events e ON e.event_id = tc.event_id
    WHERE b.booking_id = ?
  `).get(bookingId);

  if (!booking) {
    const err = new Error('Booking not found.');
    err.statusCode = 404;
    err.code = 'BOOKING_NOT_FOUND';
    throw err;
  }
  if (booking.user_id !== userId) {
    const err = new Error('Access denied to booking.');
    err.statusCode = 403;
    err.code = 'FORBIDDEN';
    throw err;
  }
  return booking;
}

function getBookingTickets(bookingId, userId) {
  const booking = getBookingById(bookingId, userId);
  if (booking.status !== 'CONFIRMED') {
    const err = new Error('Tickets are only available for CONFIRMED bookings.');
    err.statusCode = 409;
    err.code = 'TICKETS_UNAVAILABLE';
    throw err;
  }
  const db = getDb();
  return db.prepare('SELECT ticket_id, booking_id, ticket_code, issued_at FROM tickets WHERE booking_id = ? ORDER BY ticket_id').all(bookingId);
}

module.exports = {
  reserveTickets,
  cancelBooking,
  getUserBookings,
  getBookingById,
  getBookingTickets,
};
