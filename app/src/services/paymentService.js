const crypto = require('crypto');
const config = require('../config');
const { getDb } = require('../db/database');
const { writeLog } = require('../middleware/logger');

function hashPayload(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

async function callMockGateway({ bookingId, amount }) {
  const delayMs = config.mockGateway.delayMs || 0;
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return {
    outcome: config.mockGateway.outcome === 'FAILED' ? 'FAILED' : 'SUCCESS',
    gatewayRef: `GW-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
    amount,
    bookingId,
  };
}

async function processPayment({ bookingId, userId, amount, idempotencyKey, requestId }) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    const err = new Error('Valid positive payment amount is required.');
    err.statusCode = 400;
    err.code = 'INVALID_AMOUNT';
    throw err;
  }

  const db = getDb();
  const reqHash = hashPayload({ booking_id: bookingId, amount });

  // Fast-path idempotency & pre-gateway validation
  if (idempotencyKey) {
    const existing = db.prepare(
      'SELECT request_hash, response_status, response_body FROM payments WHERE booking_id = ? AND idempotency_key = ?'
    ).get(bookingId, idempotencyKey);
    if (existing) {
      if (existing.request_hash !== reqHash) {
        const err = new Error('Idempotency-Key reused with different payment payload.');
        err.statusCode = 409;
        err.code = 'IDEMPOTENCY_CONFLICT';
        throw err;
      }
      return {
        statusCode: existing.response_status || 200,
        body: JSON.parse(existing.response_body),
        idempotentReplay: true,
      };
    }
  }

  const preBooking = db.prepare(`
    SELECT b.*, tc.price
    FROM bookings b
    JOIN ticket_categories tc ON tc.category_id = b.category_id
    WHERE b.booking_id = ?
  `).get(bookingId);

  if (!preBooking) {
    const err = new Error('Booking not found.');
    err.statusCode = 404;
    err.code = 'BOOKING_NOT_FOUND';
    throw err;
  }
  if (preBooking.user_id !== userId) {
    const err = new Error('You do not have permission to pay for this booking.');
    err.statusCode = 403;
    err.code = 'FORBIDDEN';
    throw err;
  }
  if (preBooking.status !== 'PENDING_PAYMENT') {
    const err = new Error(`Booking is in final status ${preBooking.status} and cannot be paid.`);
    err.statusCode = 409;
    err.code = 'INVALID_BOOKING_STATE';
    throw err;
  }

  const expectedAmount = preBooking.price * preBooking.quantity;
  if (amount !== expectedAmount) {
    const err = new Error(`Payment amount ${amount} does not match expected total ${expectedAmount} (BR-12).`);
    err.statusCode = 400;
    err.code = 'AMOUNT_MISMATCH';
    throw err;
  }

  // Simulate external mock payment gateway
  const gwResult = await callMockGateway({ bookingId, amount });

  // Atomic post-gateway reconciliation
  db.exec('BEGIN IMMEDIATE;');
  try {
    if (idempotencyKey) {
      const existing = db.prepare(
        'SELECT request_hash, response_status, response_body FROM payments WHERE booking_id = ? AND idempotency_key = ?'
      ).get(bookingId, idempotencyKey);
      if (existing) {
        if (existing.request_hash !== reqHash) {
          db.exec('ROLLBACK;');
          const err = new Error('Idempotency-Key reused with different payment payload.');
          err.statusCode = 409;
          err.code = 'IDEMPOTENCY_CONFLICT';
          throw err;
        }
        db.exec('COMMIT;');
        return {
          statusCode: existing.response_status || 200,
          body: JSON.parse(existing.response_body),
          idempotentReplay: true,
        };
      }
    }

    const booking = db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(bookingId);
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const isExpiredByClock = nowDate > new Date(booking.expires_at);

    if (booking.status === 'PENDING_PAYMENT' && isExpiredByClock) {
      db.prepare("UPDATE bookings SET status = 'EXPIRED', updated_at = ? WHERE booking_id = ? AND status = 'PENDING_PAYMENT'").run(nowIso, bookingId);
      db.prepare('UPDATE ticket_categories SET reserved_quantity = reserved_quantity - ? WHERE category_id = ?').run(booking.quantity, booking.category_id);
      db.prepare(`
        INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
        VALUES ('BOOKING', ?, 'PENDING_PAYMENT', 'EXPIRED', 'SYSTEM_PAYMENT_CHECK', 'HOLD_EXPIRED_BEFORE_PAYMENT', ?)
      `).run(bookingId, nowIso);
      booking.status = 'EXPIRED';
    }

    if (booking.status !== 'PENDING_PAYMENT') {
      if (booking.status === 'EXPIRED' && gwResult.outcome === 'SUCCESS') {
        const exceptionId = `EXC-${crypto.randomUUID()}`;
        db.prepare(`
          INSERT INTO payment_exceptions (exception_id, booking_id, payment_id, gateway_ref, amount, reason, created_at)
          VALUES (?, ?, NULL, ?, ?, 'LATE_PAYMENT_AFTER_EXPIRY', ?)
        `).run(exceptionId, bookingId, gwResult.gatewayRef, amount, nowIso);
        db.exec('COMMIT;');

        writeLog({
          type: 'LATE_PAYMENT_EXCEPTION',
          request_id: requestId,
          booking_id: bookingId,
          exception_id: exceptionId,
          gateway_ref: gwResult.gatewayRef,
        });

        const err = new Error('Payment succeeded after booking expired; recorded as late-payment exception (BR-14).');
        err.statusCode = 409;
        err.code = 'LATE_PAYMENT_EXCEPTION';
        throw err;
      }

      db.exec('ROLLBACK;');
      const err = new Error(`Booking is in final status ${booking.status}.`);
      err.statusCode = 409;
      err.code = 'INVALID_BOOKING_STATE';
      throw err;
    }

    const paymentId = `PAY-${crypto.randomUUID()}`;

    if (gwResult.outcome === 'SUCCESS') {
      db.prepare("UPDATE bookings SET status = 'CONFIRMED', updated_at = ? WHERE booking_id = ?").run(nowIso, bookingId);
      db.prepare(`
        UPDATE ticket_categories
        SET reserved_quantity = reserved_quantity - ?,
            sold_quantity = sold_quantity + ?
        WHERE category_id = ?
      `).run(booking.quantity, booking.quantity, booking.category_id);

      const issuedTickets = [];
      const insertTicket = db.prepare('INSERT INTO tickets (ticket_id, booking_id, ticket_code, issued_at) VALUES (?, ?, ?, ?)');
      for (let i = 0; i < booking.quantity; i++) {
        const ticketId = `TKT-${crypto.randomUUID()}`;
        const ticketCode = `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        insertTicket.run(ticketId, bookingId, ticketCode, nowIso);
        issuedTickets.push({ ticket_id: ticketId, ticket_code: ticketCode, issued_at: nowIso });
      }

      const responseBody = {
        payment_id: paymentId,
        booking_id: bookingId,
        amount,
        payment_status: 'SUCCESS',
        booking_status: 'CONFIRMED',
        gateway_ref: gwResult.gatewayRef,
        tickets: issuedTickets,
      };

      db.prepare(`
        INSERT INTO payments (payment_id, booking_id, amount, status, gateway_ref, idempotency_key, request_hash, response_status, response_body, created_at, updated_at)
        VALUES (?, ?, ?, 'SUCCESS', ?, ?, ?, 200, ?, ?, ?)
      `).run(paymentId, bookingId, amount, gwResult.gatewayRef, idempotencyKey || null, reqHash, JSON.stringify(responseBody), nowIso, nowIso);

      db.prepare(`
        INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
        VALUES ('BOOKING', ?, 'PENDING_PAYMENT', 'CONFIRMED', ?, 'PAYMENT_SUCCESS', ?)
      `).run(bookingId, userId, nowIso);

      db.prepare(`
        INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
        VALUES ('PAYMENT', ?, 'INITIATED', 'SUCCESS', ?, 'GATEWAY_CONFIRMED', ?)
      `).run(paymentId, userId, nowIso);

      db.exec('COMMIT;');

      writeLog({
        type: 'PAYMENT_SUCCESS',
        request_id: requestId,
        user_id: userId,
        booking_id: bookingId,
        payment_id: paymentId,
        tickets_issued: issuedTickets.length,
      });

      return { statusCode: 200, body: responseBody, idempotentReplay: false };
    }

    // Payment FAILED
    db.prepare("UPDATE bookings SET status = 'FAILED', updated_at = ? WHERE booking_id = ?").run(nowIso, bookingId);
    db.prepare('UPDATE ticket_categories SET reserved_quantity = reserved_quantity - ? WHERE category_id = ?').run(
      booking.quantity,
      booking.category_id
    );

    const failBody = {
      payment_id: paymentId,
      booking_id: bookingId,
      amount,
      payment_status: 'FAILED',
      booking_status: 'FAILED',
      gateway_ref: gwResult.gatewayRef,
    };

    db.prepare(`
      INSERT INTO payments (payment_id, booking_id, amount, status, gateway_ref, idempotency_key, request_hash, response_status, response_body, created_at, updated_at)
      VALUES (?, ?, ?, 'FAILED', ?, ?, ?, 402, ?, ?, ?)
    `).run(paymentId, bookingId, amount, gwResult.gatewayRef, idempotencyKey || null, reqHash, JSON.stringify(failBody), nowIso, nowIso);

    db.prepare(`
      INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
      VALUES ('BOOKING', ?, 'PENDING_PAYMENT', 'FAILED', ?, 'PAYMENT_FAILED', ?)
    `).run(bookingId, userId, nowIso);

    db.prepare(`
      INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
      VALUES ('PAYMENT', ?, 'INITIATED', 'FAILED', ?, 'GATEWAY_DECLINED', ?)
    `).run(paymentId, userId, nowIso);

    db.exec('COMMIT;');

    writeLog({
      type: 'PAYMENT_FAILED',
      request_id: requestId,
      user_id: userId,
      booking_id: bookingId,
      payment_id: paymentId,
    });

    return { statusCode: 402, body: failBody, idempotentReplay: false };
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }
}

module.exports = { processPayment };
