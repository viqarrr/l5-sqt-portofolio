const crypto = require('crypto');
const config = require('../config');
const { getDb } = require('../db/database');
const { resetSeed } = require('../db/seed');
const { writeLog } = require('../middleware/logger');

function createEvent({ event_id, name, venue, event_date }) {
  if (!name || !venue || !event_date) {
    const err = new Error('name, venue, and event_date are required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  const db = getDb();
  const id = event_id || `EVT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  db.prepare(
    "INSERT INTO events (event_id, name, venue, event_date, status) VALUES (?, ?, ?, ?, 'ACTIVE')"
  ).run(id, name.trim(), venue.trim(), event_date);
  return { event_id: id, name: name.trim(), venue: venue.trim(), event_date, status: 'ACTIVE' };
}

function createCategory({ category_id, event_id, name, price, total_quantity }) {
  if (!event_id || !name || typeof price !== 'number' || typeof total_quantity !== 'number' || price < 0 || total_quantity < 0) {
    const err = new Error('Valid event_id, name, non-negative price, and non-negative total_quantity are required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  const db = getDb();
  const ev = db.prepare('SELECT event_id FROM events WHERE event_id = ?').get(event_id);
  if (!ev) {
    const err = new Error('Event not found.');
    err.statusCode = 404;
    err.code = 'EVENT_NOT_FOUND';
    throw err;
  }
  const id = category_id || `CAT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  db.prepare(
    'INSERT INTO ticket_categories (category_id, event_id, name, price, total_quantity, reserved_quantity, sold_quantity) VALUES (?, ?, ?, ?, ?, 0, 0)'
  ).run(id, event_id, name.trim(), price, total_quantity);
  return { category_id: id, event_id, name: name.trim(), price, total_quantity, reserved_quantity: 0, sold_quantity: 0 };
}

function performSeedReset() {
  const start = Date.now();
  resetSeed();
  const durationMs = Date.now() - start;
  writeLog({ type: 'ADMIN_RESET_SEED', duration_ms: durationMs });
  return { status: 'RESET_COMPLETE', duration_ms: durationMs };
}

function updateMockGateway({ outcome, delayMs }) {
  if (outcome !== undefined) {
    if (!['SUCCESS', 'FAILED'].includes(outcome)) {
      const err = new Error('outcome must be SUCCESS or FAILED.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    config.mockGateway.outcome = outcome;
  }
  if (delayMs !== undefined) {
    if (typeof delayMs !== 'number' || delayMs < 0 || delayMs > 120000) {
      const err = new Error('delayMs must be between 0 and 120000.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    config.mockGateway.delayMs = delayMs;
  }
  return { ...config.mockGateway };
}

function updateRuntimeConfig({ concurrencyMode, holdDurationSeconds }) {
  if (concurrencyMode !== undefined) {
    if (!['safe', 'unsafe'].includes(concurrencyMode)) {
      const err = new Error('concurrencyMode must be safe or unsafe.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    config.concurrencyMode = concurrencyMode;
  }
  if (holdDurationSeconds !== undefined) {
    if (typeof holdDurationSeconds !== 'number' || holdDurationSeconds < 1 || holdDurationSeconds > 3600) {
      const err = new Error('holdDurationSeconds must be between 1 and 3600.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    config.holdDurationSeconds = holdDurationSeconds;
  }
  return {
    concurrencyMode: config.concurrencyMode,
    holdDurationSeconds: config.holdDurationSeconds,
    mockGateway: config.mockGateway,
  };
}

function getAuditLogs(limit = 100) {
  const db = getDb();
  return db.prepare('SELECT * FROM audit_logs ORDER BY audit_id DESC LIMIT ?').all(limit);
}

function getPaymentExceptions() {
  const db = getDb();
  return db.prepare('SELECT * FROM payment_exceptions ORDER BY created_at DESC').all();
}

module.exports = {
  createEvent,
  createCategory,
  performSeedReset,
  updateMockGateway,
  updateRuntimeConfig,
  getAuditLogs,
  getPaymentExceptions,
};
