-- TixNusa SQL Invariant Verification Queries (INV-01 through INV-10)
-- Every query MUST return 0 violating rows for a valid state.

-- INV-01: Non-negative inventory counters
SELECT 'INV-01' AS invariant_id, category_id, total_quantity, reserved_quantity, sold_quantity
FROM ticket_categories
WHERE total_quantity < 0 OR reserved_quantity < 0 OR sold_quantity < 0;

-- INV-02: Total inventory conservation (reserved + sold <= total)
SELECT 'INV-02' AS invariant_id, category_id, total_quantity, reserved_quantity, sold_quantity
FROM ticket_categories
WHERE (reserved_quantity + sold_quantity) > total_quantity;

-- INV-03: Reserved counter matches active PENDING_PAYMENT bookings
SELECT 'INV-03' AS invariant_id, tc.category_id, tc.reserved_quantity,
       COALESCE((SELECT SUM(b.quantity) FROM bookings b WHERE b.category_id = tc.category_id AND b.status = 'PENDING_PAYMENT'), 0) AS actual_pending_qty
FROM ticket_categories tc
WHERE tc.reserved_quantity != COALESCE((SELECT SUM(b.quantity) FROM bookings b WHERE b.category_id = tc.category_id AND b.status = 'PENDING_PAYMENT'), 0);

-- INV-04: Sold counter matches CONFIRMED bookings
SELECT 'INV-04' AS invariant_id, tc.category_id, tc.sold_quantity,
       COALESCE((SELECT SUM(b.quantity) FROM bookings b WHERE b.category_id = tc.category_id AND b.status = 'CONFIRMED'), 0) AS actual_confirmed_qty
FROM ticket_categories tc
WHERE tc.sold_quantity != COALESCE((SELECT SUM(b.quantity) FROM bookings b WHERE b.category_id = tc.category_id AND b.status = 'CONFIRMED'), 0);

-- INV-05: Every CONFIRMED booking has exactly 1 SUCCESS payment matching price * quantity
SELECT 'INV-05' AS invariant_id, b.booking_id, b.quantity, tc.price,
       (SELECT COUNT(*) FROM payments p WHERE p.booking_id = b.booking_id AND p.status = 'SUCCESS') AS success_payment_count,
       (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.booking_id = b.booking_id AND p.status = 'SUCCESS') AS paid_amount
FROM bookings b
JOIN ticket_categories tc ON tc.category_id = b.category_id
WHERE b.status = 'CONFIRMED'
  AND (
    (SELECT COUNT(*) FROM payments p WHERE p.booking_id = b.booking_id AND p.status = 'SUCCESS') != 1
    OR (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.booking_id = b.booking_id AND p.status = 'SUCCESS') != (b.quantity * tc.price)
  );

-- INV-06: Non-CONFIRMED bookings have 0 SUCCESS payments unless logged as BR-14 exception
SELECT 'INV-06' AS invariant_id, b.booking_id, b.status
FROM bookings b
WHERE b.status != 'CONFIRMED'
  AND EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = b.booking_id AND p.status = 'SUCCESS')
  AND NOT EXISTS (SELECT 1 FROM payment_exceptions pe WHERE pe.booking_id = b.booking_id);

-- INV-07: Ticket count matches booking quantity for CONFIRMED, 0 otherwise; ticket_code is unique
SELECT 'INV-07a' AS invariant_id, b.booking_id, b.status, b.quantity,
       (SELECT COUNT(*) FROM tickets t WHERE t.booking_id = b.booking_id) AS ticket_count
FROM bookings b
WHERE (b.status = 'CONFIRMED' AND (SELECT COUNT(*) FROM tickets t WHERE t.booking_id = b.booking_id) != b.quantity)
   OR (b.status != 'CONFIRMED' AND (SELECT COUNT(*) FROM tickets t WHERE t.booking_id = b.booking_id) != 0);

SELECT 'INV-07b' AS invariant_id, ticket_code, COUNT(*) AS dup_count
FROM tickets
GROUP BY ticket_code
HAVING COUNT(*) > 1;

-- INV-08: Final-state immutability in audit_logs
SELECT 'INV-08' AS invariant_id, audit_id, entity_id, old_status, new_status
FROM audit_logs
WHERE entity_type = 'BOOKING'
  AND old_status IN ('CONFIRMED', 'EXPIRED', 'CANCELLED', 'FAILED');

-- INV-09: At most one PENDING_PAYMENT booking per user per category (BR-13)
SELECT 'INV-09' AS invariant_id, user_id, category_id, COUNT(*) AS pending_count
FROM bookings
WHERE status = 'PENDING_PAYMENT'
GROUP BY user_id, category_id
HAVING COUNT(*) > 1;

-- INV-10: Idempotency uniqueness
SELECT 'INV-10a' AS invariant_id, user_id, idempotency_key, COUNT(*) AS dup_count
FROM bookings
WHERE idempotency_key IS NOT NULL
GROUP BY user_id, idempotency_key
HAVING COUNT(*) > 1;

SELECT 'INV-10b' AS invariant_id, booking_id, idempotency_key, COUNT(*) AS dup_count
FROM payments
WHERE idempotency_key IS NOT NULL
GROUP BY booking_id, idempotency_key
HAVING COUNT(*) > 1;
