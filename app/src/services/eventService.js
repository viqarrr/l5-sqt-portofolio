const { getDb } = require('../db/database');

function listEvents() {
  const db = getDb();
  const events = db.prepare('SELECT event_id, name, venue, event_date, status FROM events WHERE status = ? ORDER BY event_id').all('ACTIVE');
  const categories = db.prepare(`
    SELECT category_id, event_id, name, price, total_quantity, reserved_quantity, sold_quantity,
           (total_quantity - reserved_quantity - sold_quantity) AS available_quantity
    FROM ticket_categories
    ORDER BY category_id
  `).all();

  return events.map((ev) => ({
    ...ev,
    categories: categories.filter((c) => c.event_id === ev.event_id),
  }));
}

function getEventById(eventId) {
  const db = getDb();
  const ev = db.prepare('SELECT event_id, name, venue, event_date, status FROM events WHERE event_id = ?').get(eventId);
  if (!ev) return null;
  const categories = db.prepare(`
    SELECT category_id, event_id, name, price, total_quantity, reserved_quantity, sold_quantity,
           (total_quantity - reserved_quantity - sold_quantity) AS available_quantity
    FROM ticket_categories
    WHERE event_id = ?
    ORDER BY category_id
  `).all(eventId);
  return { ...ev, categories };
}

module.exports = { listEvents, getEventById };
