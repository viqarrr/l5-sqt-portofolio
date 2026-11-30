# 01 — Requirements Analysis & Critical Review

**Document ID:** `TXN-QA-REQ-001`  
**Phase:** Phase 1 — Project Analysis and QA Planning  
**Status:** Draft for Review  
**Source References:**
- `PROJECT_BRIEF.md`
- `references/01 – Ikhtisar Proyek TixNusa (Race Condition QA).docx` (`TXN-QA-PO-001` v0.3)
- `references/03 – Test Plan TixNusa.docx` (`TXN-QA-TP-003` v0.1)
- `references/03 – Requirement Traceability Matrix TixNusa.docx` (`TXN-QA-RTM-003b` v0.1)
- `references/TXN-QA-RTM-003b_RTM.xlsx`

---

## 1. Functional Requirements (FR)

### 1.1 Existing Functional Requirements (`TXN-QA-PO-001` §10)

All 20 existing functional requirements are preserved with their original IDs:

| ID | Requirement | Business Rule(s) | Priority |
|---|---|---|---|
| **FR-001** | System displays events along with ticket categories, prices, and available quantities. | BR-01 | Medium |
| **FR-002** | Registered user can reserve a quantity of tickets from a category. | BR-02, BR-04 | High |
| **FR-003** | System rejects reservation when `available_quantity < requested_quantity` and returns an insufficient-inventory message. | BR-02, BR-03 | High |
| **FR-004** | System rejects requested quantities below 1 or above 4. | BR-04 | Medium |
| **FR-005** | Availability check and inventory update are executed as a single atomic operation. | BR-01, BR-02 | High |
| **FR-006** | System creates a `PENDING_PAYMENT` booking with expiration 10 minutes after creation (configurable for testing, e.g., 60s). | BR-05 | High |
| **FR-007** | System allows checkout and payment submission for a `PENDING_PAYMENT` booking. | BR-06, BR-12 | High |
| **FR-008** | When payment succeeds within the hold period, system confirms the booking (`CONFIRMED`), moves `reserved_quantity` to `sold_quantity`, and issues tickets. | BR-06, BR-08, BR-09 | High |
| **FR-009** | When payment fails, system marks booking `FAILED` and releases `reserved_quantity`. | BR-07 | High |
| **FR-010** | System marks unpaid bookings `EXPIRED` after hold expiration and releases `reserved_quantity`. | BR-05, BR-07 | High |
| **FR-011** | User can cancel a `PENDING_PAYMENT` booking (`CANCELLED`), releasing `reserved_quantity`. | BR-07 | Medium |
| **FR-012** | System prevents any status transition on a booking in a final state (`CONFIRMED`, `EXPIRED`, `CANCELLED`, `FAILED`). | BR-11 | High |
| **FR-013** | Repeated booking requests with the same `idempotency_key` return the original result without creating a second booking. | BR-10 | High |
| **FR-014** | Repeated payment requests with the same `idempotency_key` return the original result without creating a second payment. | BR-10 | High |
| **FR-015** | System generates one unique ticket (`ticket_code`) per booking quantity, only for `CONFIRMED` bookings. | BR-09 | High |
| **FR-016** | System rejects payment where `amount != category.price * booking.quantity`. | BR-12 | Medium |
| **FR-017** | Late payment success arriving after booking expiration does not confirm the booking and is recorded as a late-payment exception. | BR-14 | High |
| **FR-018** | System rejects a second `PENDING_PAYMENT` booking by the same user for the same category. | BR-13 | Medium |
| **FR-019** | Displayed availability equals `total_quantity - reserved_quantity - sold_quantity` at query time. | BR-01 | Medium |
| **FR-020** | System writes an audit log entry for every booking and payment status change. | BR-06, BR-07 | Medium |

### 1.2 Proposed Additional Functional Requirements (Gap Closure)

These requirements address gaps between `PROJECT_BRIEF.md` / Master Instruction and `TXN-QA-PO-001`:

| ID | Requirement | Rationale / Source | Priority |
|---|---|---|---|
| **FR-021** | **Authentication & Session Control:** Seeded users (`USR-001`..`USR-200`) authenticate via `/api/auth/login` (receiving a signed token/session) so user identity is verified rather than trusted from raw request body fields. | Required for OWASP security testing & `TC-003`..`TC-011` preconditions ("user login"). | High |
| **FR-022** | **Admin / Test-Control Endpoints (Local Test Env Only):** Provide controlled endpoints/CLI to (a) create/view events & categories, (b) reset database to deterministic seed, (c) configure mock payment gateway mode (`success`, `fail`, `delay_ms`), and (d) toggle concurrency-control mode (`safe` vs `unsafe` baseline) per `OI-13` / `PR-01`. | `PROJECT_BRIEF.md` §3 ("Basic administrative functionality for managing events and test data") and `TXN-QA-TP-003` `OI-13`. | Medium |
| **FR-023** | **Idempotency Payload Mismatch Guard:** If an `idempotency_key` is reused with a different request payload (e.g., different `category_id` or `quantity`), reject with `409 Conflict` / `422` rather than silently returning the old response. | Resolves ambiguity in `BR-10` / `FR-013` / `FR-014`. | Medium |

---

## 2. Non-Functional Requirements (NFR)

### 2.1 Existing NFRs (`TXN-QA-PO-001` §11)

Note: Performance thresholds marked *(proposed)* are initial targets for an isolated local test environment and will be confirmed/adjusted after baseline measurement (`TC-037`).

| ID | Category | Requirement | Measurable Target |
|---|---|---|---|
| **NFR-001** | Data Integrity | Inventory never becomes negative or exceeds `total_quantity` under any load. | 0 violations (`INV-01`, `INV-02`) |
| **NFR-002** | Concurrency Correctness | For `N` concurrent reservations on `K` remaining tickets, total reserved obeys `BR-02` and `BR-03`. | 0 oversell, 0 under-sell |
| **NFR-003** | Consistency | Booking, payment, and ticket states remain consistent after every execution. | 0 inconsistent records |
| **NFR-004** | Response Time | Reservation endpoint P95 latency under baseline load. | `P95 <= 1,000 ms` *(proposed)* |
| **NFR-005** | Response Time | Reservation endpoint P95 latency under target load test. | `P95 <= 2,000 ms` *(proposed)* |
| **NFR-006** | Error Rate | Unexpected server errors (`5xx`, timeouts) during load test (business rejections like `409`/`400` excluded). | `<= 1%` |
| **NFR-007** | Throughput | Sustain target request rate without unbounded queue growth. | Defined after baseline (`TC-037`) |
| **NFR-008** | Resource Usage | Application and database CPU/memory during load test. | `CPU <= 80%`, no unbounded memory growth *(proposed)* |
| **NFR-009** | Stress Resilience | Above capacity, system degrades gracefully without data corruption. | 0 data corruption (`INV-01`..`INV-10` pass) |
| **NFR-010** | Spike Recovery | Response time returns to baseline range after a sudden traffic spike. | Recovery `<= 60 s` *(proposed)* |
| **NFR-011** | Idempotency | Duplicate requests do not create duplicate records, including under concurrency. | 0 duplicate records |
| **NFR-012** | Expiration Accuracy | Expired holds are released promptly after `expires_at`. | Released `<= 60 s` after `expires_at` *(proposed)* |
| **NFR-013** | Auditability | Every booking and payment state transition is traceable in logs and database. | 100% recorded |
| **NFR-014** | Testability | Test environment can be reset to clean seed state before each test run. | Reset `<= 5 minutes` |

### 2.2 Proposed Additional NFRs (7-Competency Coverage)

| ID | Category | Requirement | Measurable Target |
|---|---|---|---|
| **NFR-015** | Static Code Quality | Source code passes static analysis / linting without unaddressed high-severity defects or security smells. | 0 critical/high linter or SAST findings |
| **NFR-016** | Security Baseline | API enforces authentication, ownership checks (no IDOR on bookings/tickets/cancel/pay), input validation, and safe error responses (no stack traces/SQL leaks). | 0 high/critical OWASP-aligned findings |
| **NFR-017** | Usability / UAT | End-to-end user booking, payment, cancellation, and e-ticket retrieval workflows are clear and operable via the UI. | 100% UAT scenarios accepted |

---

## 3. Business Rules (`BR-01` to `BR-14`)

Preserved verbatim in meaning from `TXN-QA-PO-001` §9:

- **BR-01:** Each category has a fixed `total_quantity`. `sold_quantity + reserved_quantity <= total_quantity`.
- **BR-02:** Reservation succeeds only if `available_quantity >= requested_quantity` at the atomic reservation step.
- **BR-03:** Reservations are all-or-nothing; partial quantities are never reserved.
- **BR-04:** Quantity per booking must be between `1` and `4` inclusive.
- **BR-05:** Reservations are held for 10 minutes (`600s` production default; `60s` configurable in test environment).
- **BR-06:** A booking transitions to `CONFIRMED` only if payment is `SUCCESS` and the hold period has not expired.
- **BR-07:** When a booking becomes `FAILED`, `EXPIRED`, or `CANCELLED`, `reserved_quantity` is released **exactly once**.
- **BR-08:** `reserved_quantity` moves to `sold_quantity` **exactly once** upon booking confirmation.
- **BR-09:** Tickets are generated only for `CONFIRMED` bookings, 1 unique `ticket_code` per unit of `quantity`.
- **BR-10:** Booking and payment requests carry an `idempotency_key`; repeated keys return the original outcome without creating duplicate records.
- **BR-11:** Bookings in a final state (`CONFIRMED`, `EXPIRED`, `CANCELLED`, `FAILED`) cannot change state.
- **BR-12:** Payment `amount` must equal `category.price * booking.quantity`.
- **BR-13:** A user may have at most one `PENDING_PAYMENT` booking per ticket category at a time.
- **BR-14:** A late `SUCCESS` payment callback/result on an already-`EXPIRED` booking must not confirm the booking and must be logged in an exception table.

---

## 4. System & Project Risks

### 4.1 Product Risks (`R-01` to `R-12` from `TXN-QA-RTM-003b_RTM.xlsx`, plus `R-13`..`R-14`)

Scale: `Score = Probability (1–5) × Impact (1–5)`. Critical `>= 15`, High `10–14`, Medium `5–9`, Low `<= 4`.

| ID | Risk Description | P | I | Score | Priority |
|---|---|---|---|---|---|
| **R-01** | Overselling: confirmed or reserved tickets exceed `total_quantity`. | 4 | 5 | 20 | Critical |
| **R-02** | Multiple active `PENDING_PAYMENT` bookings created for the same single remaining ticket. | 4 | 4 | 16 | Critical |
| **R-03** | Negative inventory or `reserved_quantity + sold_quantity > total_quantity`. | 3 | 5 | 15 | Critical |
| **R-04** | Lost update on `reserved_quantity` or `sold_quantity` counters. | 3 | 4 | 12 | High |
| **R-05** | Double inventory release when cancellation and expiration occur concurrently. | 3 | 4 | 12 | High |
| **R-06** | `CONFIRMED` booking without `SUCCESS` payment, or vice versa. | 3 | 5 | 15 | Critical |
| **R-07** | Successful payment arrives simultaneously with expiration, causing inconsistent state. | 3 | 4 | 12 | High |
| **R-08** | Duplicate booking or payment caused by concurrent duplicate requests. | 3 | 4 | 12 | High |
| **R-09** | Duplicate tickets issued or duplicate `ticket_code`. | 2 | 4 | 8 | Medium |
| **R-10** | Violation of one-`PENDING_PAYMENT`-booking-per-user-per-category rule (`BR-13`). | 3 | 2 | 6 | Medium |
| **R-11** | System degradation or `5xx` errors under high load and traffic spikes. | 3 | 4 | 12 | High |
| **R-12** | Displayed availability out of sync with database state. | 4 | 2 | 8 | Medium |
| **R-13** *(New)* | Broken access control / IDOR: user accesses, pays for, or cancels another user's booking or e-ticket. | 3 | 4 | 12 | High |
| **R-14** *(New)* | Unhandled static code defects (e.g., race-prone non-transactional queries, unvalidated inputs, SQL/XSS issues). | 3 | 3 | 9 | Medium |

---

## 5. Ambiguities, Conflicts, and Gaps Identified

Critical review of `PROJECT_BRIEF.md` against the `references/` documents surfaced the following issues:

1. **Scope Conflict — Security Testing:**
   - *Conflict:* The Master Instruction mandates **Software Security Testing** (OWASP-guided) as one of 7 core competencies, whereas `TXN-QA-PO-001` §5.2 and `TXN-QA-TP-003` §2 explicitly exclude security testing.
   - *Resolution Proposal:* Bring **application-level OWASP security testing** (authentication checks, IDOR/authorization on bookings & tickets, input validation/injection, rate/error-handling hygiene) into scope for the local SUT, while keeping external infrastructure/network pentesting out of scope.
2. **Scope Conflict — Administrative Functionality:**
   - *Conflict:* `PROJECT_BRIEF.md` §3 lists *"Basic administrative functionality for managing events and test data"*, whereas `TXN-QA-PO-001` §5.2 excludes *"back-office admin"*.
   - *Resolution Proposal:* Implement minimal admin/test-control endpoints (protected by admin role/token in local test env) for event/category management, database seed reset, mock gateway configuration, and concurrency-mode toggle (`OI-13`).
3. **Missing Referenced Document (`TXN-QA-RA-002`):**
   - *Gap:* `TXN-QA-TP-003`, `TXN-QA-TC-004`, `TXN-QA-RTM-003b`, and `TXN-QA-EL-005` all reference `TXN-QA-RA-002` for **Database Invariants `INV-01`..`INV-10`** and **Concurrency Test Scenarios `CT-01`..`CT-10`**, but `TXN-QA-RA-002` is missing from `references/`.
   - *Resolution Proposal:* Formally define `INV-01`..`INV-10` (Section 6 below) and `CT-01`..`CT-10` (in `docs/03-test-plan.md`) so all references in `TC-001`..`TC-041` (`Inv-OK`) are unambiguous and verifiable via SQL.
4. **Missing Competency Coverage in Existing 41 Test Cases:**
   - *Gap:* Existing `TC-001`..`TC-041` cover Manual Functional, Concurrency, and Performance, but do **not** include explicit test cases or scenarios for **Security Testing**, **Static Code Testing**, **Automated UI/API Regression**, or **User Acceptance Testing (UAT)**.
   - *Resolution Proposal:* Preserve `TC-001`..`TC-041` intact and add dedicated test suites/IDs (`SEC-001`+, `UAT-001`+, `AUTO-001`+, `STAT-001`+) in Phase 1 planning.
5. **Authentication Mechanism Unspecified:**
   - *Ambiguity:* `TC-003`..`TC-011` assume `USR-001`..`USR-200` are "logged in", but no login endpoint, token format, or password scheme is specified.
   - *Resolution Proposal:* Define JWT-based authentication (`POST /api/auth/login`) with seeded credentials for `USR-001`..`USR-200` and `ADMIN-001`.
6. **Idempotency Key Reuse with Different Payload:**
   - *Ambiguity:* `FR-013`/`FR-014` do not specify behavior when the same `idempotency_key` is sent with different parameters.
   - *Resolution Proposal:* Store request hash alongside `idempotency_key`; return `409 Conflict` on payload mismatch (`FR-023`).
7. **Language Alignment:**
   - *Observation:* `references/` documents are in Indonesian while `PROJECT_BRIEF.md` and Master Instruction are in English.
   - *Resolution Proposal:* Author new portfolio documentation (`docs/*.md`, `README.md`) in English while preserving exact original IDs (`FR-xxx`, `NFR-xxx`, `BR-xxx`, `R-xx`, `TC-xxx`) and keeping existing `.xlsx` workbooks structurally intact.

---

## 6. Measurable Acceptance Criteria & Database Invariants (`INV-01`–`INV-10`)

To close the missing `TXN-QA-RA-002` reference, every test case marked `Inv-OK` must verify the following 10 SQL-verifiable database invariants:

| Invariant ID | Rule Description | Verification Condition (0 Violating Rows Required) |
|---|---|---|
| **INV-01** | Non-negative inventory counters | `total_quantity >= 0 AND reserved_quantity >= 0 AND sold_quantity >= 0` |
| **INV-02** | Total inventory conservation | `reserved_quantity + sold_quantity <= total_quantity` |
| **INV-03** | Reserved counter matches active holds | For each category, `reserved_quantity = SUM(bookings.quantity WHERE status = 'PENDING_PAYMENT')` |
| **INV-04** | Sold counter matches confirmed bookings | For each category, `sold_quantity = SUM(bookings.quantity WHERE status = 'CONFIRMED')` |
| **INV-05** | Confirmed booking has exactly one successful payment | Every `CONFIRMED` booking has `COUNT(payments WHERE status = 'SUCCESS') = 1` and `amount = price * quantity` |
| **INV-06** | Non-confirmed booking has no successful payment (unless logged as BR-14 exception) | Bookings in `PENDING_PAYMENT`, `CANCELLED`, `FAILED`, or `EXPIRED` have `0` `SUCCESS` payments unless a matching `payment_exceptions` record exists |
| **INV-07** | Ticket count & uniqueness | `CONFIRMED` bookings have `COUNT(tickets) = booking.quantity`; non-`CONFIRMED` bookings have `0` tickets; all `ticket_code` values are unique |
| **INV-08** | Final-state immutability in audit log | No `audit_logs` row has `old_status IN ('CONFIRMED','EXPIRED','CANCELLED','FAILED')` |
| **INV-09** | Single active hold per user per category (`BR-13`) | `SELECT user_id, category_id FROM bookings WHERE status = 'PENDING_PAYMENT' GROUP BY 1,2 HAVING COUNT(*) > 1` returns 0 rows |
| **INV-10** | Idempotency uniqueness | No duplicate `idempotency_key` values in `bookings` (per endpoint/user scope) or `payments` |

---

## 7. Unresolved Decisions for Review

Before Phase 2 (Implementation) begins, please confirm or adjust:
1. **Concurrence Demonstration Mode (`OI-13`):** Confirm whether the SUT should include an admin-only `CONCURRENCY_MODE=unsafe|safe` toggle (defaulting to `safe`, with `unsafe` available to demonstrate and reproduce race conditions before verifying the `safe` fix).
2. **Scope Inclusion of Security & Admin Endpoints:** Confirm the proposed resolution of Conflicts #1 and #2 above (including OWASP-guided API security tests and minimal admin/test-control endpoints).
3. **Hold Period in Test Environment:** Confirm `60` seconds as the default test-environment hold duration (`OI-03`).
