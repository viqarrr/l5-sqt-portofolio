const config = require('../config');
const { getDb } = require('../db/database');
const { writeLog } = require('../middleware/logger');

let timer = null;

function expireOverdueBookings() {
  const db = getDb();
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const overdue = db.prepare(`
      SELECT booking_id, category_id, quantity
      FROM bookings
      WHERE status = 'PENDING_PAYMENT' AND expires_at <= ?
    `).all(nowIso);

    for (const b of overdue) {
      const upd = db.prepare(`
        UPDATE bookings SET status = 'EXPIRED', updated_at = ?
        WHERE booking_id = ? AND status = 'PENDING_PAYMENT'
      `).run(nowIso, b.booking_id);

      if (upd.changes === 1) {
        db.prepare('UPDATE ticket_categories SET reserved_quantity = reserved_quantity - ? WHERE category_id = ?').run(
          b.quantity,
          b.category_id
        );
        db.prepare(`
          INSERT INTO audit_logs (entity_type, entity_id, old_status, new_status, actor, reason, created_at)
          VALUES ('BOOKING', ?, 'PENDING_PAYMENT', 'EXPIRED', 'EXPIRY_WORKER', 'HOLD_TIMEOUT', ?)
        `).run(b.booking_id, nowIso);

        writeLog({
          type: 'BOOKING_EXPIRED',
          booking_id: b.booking_id,
          category_id: b.category_id,
          quantity_released: b.quantity,
        });
      }
    }

    db.exec('COMMIT;');
    return overdue.length;
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    writeLog({ type: 'EXPIRY_WORKER_ERROR', message: err.message });
    return 0;
  }
}

function startExpiryWorker() {
  if (timer) return;
  const intervalMs = Math.max(1, config.expiryPollSeconds) * 1000;
  timer = setInterval(expireOverdueBookings, intervalMs);
  timer.unref();
}

function stopExpiryWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { expireOverdueBookings, startExpiryWorker, stopExpiryWorker };
