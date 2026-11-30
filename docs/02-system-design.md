# 02 — System Design & Architecture Specification

**Document ID:** `TXN-QA-ARCH-002`  
**Phase:** Phase 1 — Project Analysis and QA Planning  
**Status:** Proposed Design (Pre-Implementation)  
**Target Environment:** Isolated Localhost / Containerized Test Environment

---

## 1. Architecture Overview

TixNusa is designed as a lightweight, testable, three-tier local web application (Web UI + REST API + Relational Database) with an embedded **Mock Payment Gateway** and a **Background Hold-Expiration Worker**.

```mermaid
flowchart TD
    UI["Web UI (HTML/CSS/JS - Event Catalog, Checkout, My Bookings)"]
    JM["Apache JMeter / Automated API & Security Suites"]
    PW["Playwright Browser Suite"]
    API["REST API Server (Express / FastAPI)"]
    AUTH["Auth Middleware (JWT + Role Guard)"]
    SVC["Booking, Inventory, Payment & Expiry Services"]
    MOCK["Mock Payment Gateway (Configurable: success / fail / delay_ms)"]
    JOB["Hold Expiration Worker (Scheduled Interval)"]
    DB[("Relational Database (SQLite / PostgreSQL)")]
    LOG["Structured Logs (logs/app.log)"]

    UI --> API
    JM --> API
    PW --> UI
    API --> AUTH --> SVC
    SVC --> MOCK
    SVC --> DB
    JOB --> DB
    SVC --> LOG
    JOB --> LOG
```

### Design Priorities
1. **Testability over visual complexity:** Simple, deterministic UI with `data-testid` attributes for Playwright and clean JSON REST APIs for JMeter/automated tests.
2. **Observability:** Structured JSON logging for every reservation decision, status transition, mock gateway callback, and expiration sweep.
3. **Controlled Concurrency Reproduction (`OI-13` / `PR-01`):** Supports `CONCURRENCY_MODE=safe` (default, atomic transactions) and `CONCURRENCY_MODE=unsafe` (read-then-write without locking, for reproducing and evidencing race conditions before verifying fixes).

---

## 2. Proposed Technology Stack

| Layer | Proposed Technology | Rationale |
|---|---|---|
| **Backend API** | **Node.js (v24) + Express** (or Python 3.11 + FastAPI) | Fast local startup, native async I/O to expose TOCTOU race conditions under concurrent requests, mature linting/SAST ecosystem. |
| **Frontend UI** | Server-served **HTML5 / Vanilla JS / CSS** | Zero build-step fragility, fast page loads, deterministic DOM with `data-testid` selectors for Playwright & UAT. |
| **Database** | **PostgreSQL** (if available) or **SQLite (WAL mode)** | Relational ACID transactions, foreign keys, `CHECK` constraints, and direct SQL queryability for `INV-01`..`INV-10`. |
| **Mock Payment** | **Internal Mock Gateway Module** | Deterministic outcomes (`success`, `fail`) and configurable `delay_ms` to test late-payment race conditions (`TC-020`, `TC-032`). |
| **Static Analysis** | **ESLint + eslint-plugin-security** (JS/TS) or **Ruff + Bandit** (Python) | Covers **Static Code Testing** competency with machine-readable reports. |
| **Test Automation** | **Playwright** (UI/E2E) + **Vitest/Supertest or Pytest** (API) | Covers **Automated Software Testing** competency. |
| **Concurrency & Stress** | **Apache JMeter** (Java 8+ already present) | Uses `Synchronizing Timer` for simultaneous burst requests (`TC-025`..`TC-036`) and load/stress/spike profiles (`TC-037`..`TC-040`). |

---

## 3. Database Structure

### 3.1 Core Tables

1. **`users`**
   - `user_id` (PK, e.g., `USR-001`..`USR-200`, `ADMIN-001`)
   - `username`, `password_hash`, `role` (`USER` | `ADMIN`), `created_at`
2. **`events`**
   - `event_id` (PK, e.g., `EVT-001`), `name`, `venue`, `event_date`, `status` (`ACTIVE` | `INACTIVE`)
3. **`ticket_categories`**
   - `category_id` (PK, e.g., `CAT-001`), `event_id` (FK -> `events`), `name`, `price` (integer IDR), `total_quantity`, `reserved_quantity`, `sold_quantity`
   - Constraints (in `safe` mode): `CHECK (total_quantity >= 0)`, `CHECK (reserved_quantity >= 0)`, `CHECK (sold_quantity >= 0)`, `CHECK (reserved_quantity + sold_quantity <= total_quantity)`
   - Derived view field: `available_quantity = total_quantity - reserved_quantity - sold_quantity`
4. **`bookings`**
   - `booking_id` (PK, UUID), `user_id` (FK), `category_id` (FK), `quantity` (`1..4`), `status` (`PENDING_PAYMENT` | `CONFIRMED` | `EXPIRED` | `CANCELLED` | `FAILED`), `idempotency_key`, `request_hash`, `created_at`, `expires_at`, `updated_at`
   - Unique index: `(user_id, idempotency_key)`
   - Partial unique index (in `safe` mode, `BR-13`): `UNIQUE (user_id, category_id) WHERE status = 'PENDING_PAYMENT'`
5. **`payments`**
   - `payment_id` (PK, UUID), `booking_id` (FK), `amount`, `status` (`INITIATED` | `SUCCESS` | `FAILED`), `gateway_ref`, `idempotency_key`, `request_hash`, `created_at`, `updated_at`
   - Unique index: `(booking_id, idempotency_key)`
6. **`tickets`**
   - `ticket_id` (PK, UUID), `booking_id` (FK), `ticket_code` (UNIQUE, e.g., `TXN-EVT001-XXXX`), `issued_at`
7. **`audit_logs`**
   - `audit_id` (PK, autoincrement), `entity_type` (`BOOKING` | `PAYMENT`), `entity_id`, `old_status`, `new_status`, `actor`, `reason`, `created_at`
8. **`payment_exceptions`** (`BR-14`)
   - `exception_id` (PK, UUID), `booking_id` (FK), `payment_id`, `gateway_ref`, `amount`, `reason` (`LATE_PAYMENT_AFTER_EXPIRY`), `created_at`

### 3.2 Seed Data (`TXN-QA-PO-001` §8.4)
- `EVT-001` (*Nusa Music Fest*):
  - `CAT-001` Regular — IDR 250,000 — `total_quantity: 100`
  - `CAT-002` VIP — IDR 750,000 — `total_quantity: 10`
  - `CAT-003` Last-Ticket Test — IDR 500,000 — `total_quantity: 1`
- `EVT-002` (*Nusa Tech Summit*):
  - `CAT-004` Standard — IDR 300,000 — `total_quantity: 5`
- Users: `USR-001` through `USR-200` (`USER` role) + `ADMIN-001` (`ADMIN` role).

---

## 4. Main Application Workflows

### 4.1 Booking Reservation (`POST /api/bookings`)
1. Authenticate user (`USR-xxx`) from JWT/session.
2. Validate `category_id` exists and `quantity` is integer in `[1, 4]` (`BR-04`).
3. Check `Idempotency-Key` header: if key exists for user, verify `request_hash` matches (if mismatch -> `409 Conflict`, `FR-023`); if match -> return stored response (`FR-013`).
4. Enforce `BR-13`: check if user already has `PENDING_PAYMENT` booking for `category_id`.
5. **Atomic step (`CONCURRENCY_MODE=safe`):** Within a DB transaction, execute conditional update `UPDATE ticket_categories SET reserved_quantity = reserved_quantity + :qty WHERE category_id = :id AND (total_quantity - reserved_quantity - sold_quantity) >= :qty`. If 0 rows updated -> rollback & return `409 Conflict` ("Insufficient inventory").
   *(In `unsafe` mode: read `available`, optional micro-yield, then update — intentionally vulnerable to TOCTOU for demonstration).*
6. Insert `bookings` (`PENDING_PAYMENT`, `expires_at = now + HOLD_DURATION_SECONDS`) and `audit_logs` (`NULL -> PENDING_PAYMENT`).

### 4.2 Checkout & Simulated Payment (`POST /api/bookings/:id/pay`)
1. Authenticate user and verify `booking.user_id === current_user.user_id` (prevents IDOR, `R-13`).
2. Check `Idempotency-Key` (`FR-014`).
3. Validate `booking.status === 'PENDING_PAYMENT'` (`FR-012`) and `amount === category.price * booking.quantity` (`BR-12`).
4. Call Mock Payment Gateway (applies configured `delay_ms` and returns `SUCCESS` or `FAILED`).
5. **Post-gateway atomic transaction:**
   - Re-fetch booking with lock/atomic condition.
   - If `booking.status !== 'PENDING_PAYMENT'` (e.g., expired by background job during `delay_ms`):
     - If gateway returned `SUCCESS`, insert into `payment_exceptions` (`BR-14`), do **not** confirm booking or issue tickets, return `409 Conflict`.
   - If gateway returned `SUCCESS` and `now <= booking.expires_at`:
     - Update `booking.status = 'CONFIRMED'`, `reserved_quantity -= qty`, `sold_quantity += qty`, insert `payments` (`SUCCESS`), insert `quantity` rows into `tickets`, write `audit_logs`.
   - If gateway returned `FAILED`:
     - Update `booking.status = 'FAILED'`, `reserved_quantity -= qty`, insert `payments` (`FAILED`), write `audit_logs`.

### 4.3 Cancellation (`POST /api/bookings/:id/cancel`) & Expiration Worker
- **Cancellation:** Atomically update `bookings SET status = 'CANCELLED' WHERE booking_id = :id AND user_id = :uid AND status = 'PENDING_PAYMENT'`. Only if 1 row updated, decrement `reserved_quantity` (`BR-07`) and write `audit_logs`.
- **Expiration Worker:** Runs every `EXPIRY_POLL_SECONDS` (e.g., `5s` in test env so release happens well within `60s` per `NFR-012`). Atomically updates `PENDING_PAYMENT` bookings where `expires_at < now` to `EXPIRED`, decrements `reserved_quantity` once per transitioned row, and writes `audit_logs`.

---

## 5. API Boundaries & User Roles

| Role | Endpoints Accessible |
|---|---|
| **Guest** | `GET /api/health`, `GET /api/events`, `GET /api/events/:id`, `POST /api/auth/login` |
| **Registered User (`USR-001`..`USR-200`)** | `POST /api/bookings`, `GET /api/bookings`, `GET /api/bookings/:id`, `POST /api/bookings/:id/pay`, `POST /api/bookings/:id/cancel`, `GET /api/bookings/:id/tickets` (owner-only) |
| **Admin (`ADMIN-001`)** | `POST /api/admin/events`, `POST /api/admin/categories`, `POST /api/admin/reset-seed`, `POST /api/admin/mock-gateway`, `POST /api/admin/config`, `GET /api/admin/audit-logs`, `GET /api/admin/exceptions` |

---

## 6. Testability & Observability Features

1. **Deterministic Seed Reset (`NFR-014`):** `POST /api/admin/reset-seed` + CLI script `scripts/reset-db` restores `EVT-001`, `EVT-002`, `CAT-001`..`CAT-004`, and `USR-001`..`USR-200` in `< 5 seconds`.
2. **Configurable Hold & Poll Timers:** `HOLD_DURATION_SECONDS` (default `600`, test `60`) and `EXPIRY_POLL_SECONDS` (default `5`).
3. **Mock Gateway Control:** Runtime configuration of outcome (`success` | `fail`) and `delay_ms` (`0..120000`) per test case (`TC-016`, `TC-020`, `TC-032`).
4. **Concurrency Mode Toggle:** `CONCURRENCY_MODE=safe|unsafe` (`OI-13`) so race conditions can be demonstrated and then regression-verified.
5. **SQL Invariant Verification Script:** `scripts/verify_invariants.sql` (or Python/Node runner) executing `INV-01`..`INV-10` after every concurrency/stress run.
6. **Structured Logging:** Every request logs `timestamp`, `request_id`, `user_id`, `endpoint`, `booking_id`, `status_transition`, `duration_ms`, and `error_code` to `logs/app.log`.
