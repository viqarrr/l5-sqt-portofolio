const crypto = require('crypto');
const config = require('../config');
const { getDb, initSchema } = require('./database');

let cachedDefaultHash = null;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function getDefaultTestPasswordHash() {
  if (!cachedDefaultHash) {
    cachedDefaultHash = hashPassword(config.defaultTestPassword);
  }
  return cachedDefaultHash;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash).split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function resetSeed(db = getDb()) {
  initSchema(db);
  const now = new Date().toISOString();
  const defaultHash = getDefaultTestPasswordHash();

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec('DELETE FROM payment_exceptions;');
    db.exec('DELETE FROM audit_logs;');
    db.exec('DELETE FROM tickets;');
    db.exec('DELETE FROM payments;');
    db.exec('DELETE FROM bookings;');
    db.exec('DELETE FROM ticket_categories;');
    db.exec('DELETE FROM events;');
    db.exec('DELETE FROM users;');

    const insertUser = db.prepare(
      'INSERT INTO users (user_id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (let i = 1; i <= 200; i++) {
      const id = `USR-${String(i).padStart(3, '0')}`;
      insertUser.run(id, id.toLowerCase(), defaultHash, 'USER', now);
    }
    insertUser.run('ADMIN-001', 'admin', defaultHash, 'ADMIN', now);

    const insertEvent = db.prepare(
      'INSERT INTO events (event_id, name, venue, event_date, status) VALUES (?, ?, ?, ?, ?)'
    );
    insertEvent.run('EVT-001', 'Nusa Music Fest', 'Jakarta Convention Hall', '2026-12-15T19:00:00Z', 'ACTIVE');
    insertEvent.run('EVT-002', 'Nusa Tech Summit', 'Bandung Innovation Center', '2026-12-20T09:00:00Z', 'ACTIVE');

    const insertCat = db.prepare(
      'INSERT INTO ticket_categories (category_id, event_id, name, price, total_quantity, reserved_quantity, sold_quantity) VALUES (?, ?, ?, ?, ?, 0, 0)'
    );
    insertCat.run('CAT-001', 'EVT-001', 'Regular', 250000, 100);
    insertCat.run('CAT-002', 'EVT-001', 'VIP', 750000, 10);
    insertCat.run('CAT-003', 'EVT-001', 'Last-Ticket Test', 500000, 1);
    insertCat.run('CAT-004', 'EVT-002', 'Standard', 300000, 5);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  resetSeed,
};
