# TixNusa — Test Data & Reset Specification

**Document ID:** `TXN-QA-DATA-003`  
**Version:** 1.0  
**Seed Script:** [seed.js](file:///D:/viqar_projects/l5-sqt-portofolio/app/src/db/seed.js) | [reset-db.js](file:///D:/viqar_projects/l5-sqt-portofolio/app/scripts/reset-db.js)

---

## 1. Test Accounts & Roles

All accounts are synthetic and created by the deterministic seed script (`DEFAULT_TEST_PASSWORD` = `TixNusaTest123!`).

| Account Range | Role | Count | Usage |
|---|---|---|---|
| `usr-001` .. `usr-200` (`USR-001`..`USR-200`) | `USER` | 200 | Manual tests (`TC-003`–`TC-024`), JMeter concurrent threads (`TC-025`–`TC-040`), Playwright & Security tests. |
| `admin` (`ADMIN-001`) | `ADMIN` | 1 | Admin event creation, seed reset (`POST /api/admin/reset-seed`), mock gateway config, audit/exception inspection. |
| Dynamic (`POST /api/auth/register`) | `USER` | As needed | Registration & UAT scenarios (`UAT-001`, `SEC-002`). |

---

## 2. Seeded Event & Ticket Inventory Data

| Event ID | Event Name | Venue | Category ID | Category Name | Price (IDR) | `total_quantity` | Initial `reserved` / `sold` | Primary Test Purpose |
|---|---|---|---|---|---|---|---|---|
| `EVT-001` | Nusa Music Fest | Jakarta Convention Hall | `CAT-001` | Regular | 250,000 | 100 | 0 / 0 | Standard booking, boundary (`1..4`), idempotency, large contention (`TC-028`) |
| `EVT-001` | Nusa Music Fest | Jakarta Convention Hall | `CAT-002` | VIP | 750,000 | 10 | 0 / 0 | Parallel reserve + pay (`TC-029`) |
| `EVT-001` | Nusa Music Fest | Jakarta Convention Hall | `CAT-003` | Last-Ticket Test | 500,000 | 1 | 0 / 0 | Last-ticket race condition (`TC-009`, `TC-010`, `TC-025`) |
| `EVT-002` | Nusa Tech Summit | Bandung Innovation Center | `CAT-004` | Standard | 300,000 | 5 | 0 / 0 | All-or-nothing (`TC-008`, `TC-027`), limited stock (`TC-026`), late payment (`TC-032`) |

---

## 3. Booking & Payment State Models

### Booking State Transitions
- `NULL -> PENDING_PAYMENT` (Reservation created; `reserved += qty`)
- `PENDING_PAYMENT -> CONFIRMED` (Payment `SUCCESS` before `expires_at`; `reserved -= qty`, `sold += qty`, tickets issued)
- `PENDING_PAYMENT -> FAILED` (Payment `FAILED`; `reserved -= qty`)
- `PENDING_PAYMENT -> EXPIRED` (Hold timeout; `reserved -= qty`)
- `PENDING_PAYMENT -> CANCELLED` (User cancel; `reserved -= qty`)
- **Final states (immutable per `BR-11`):** `CONFIRMED`, `FAILED`, `EXPIRED`, `CANCELLED`.

### Payment Simulation Scenarios (`POST /api/admin/mock-gateway`)
| Scenario | `outcome` | `delayMs` | Used In |
|---|---|---|---|
| Normal success | `SUCCESS` | `0` | `TC-012`, `TC-023`, `TC-029`, `TC-034`, `TC-035` |
| Gateway decline | `FAILED` | `0` | `TC-016`, `AUTO-004` |
| Late payment after expiry | `SUCCESS` | `> HOLD_DURATION_SECONDS * 1000` (e.g., `65000`) | `TC-020`, `TC-032` |

---

## 4. Database Reset Procedures (`NFR-014`)

1. **CLI Reset (offline or between suites):**
   ```powershell
   Set-Location app
   npm.cmd run reset-db
   npm.cmd run verify-invariants
   ```
2. **API Reset (during automated/JMeter runs, authenticated as `ADMIN-001`):**
   - `POST /api/admin/reset-seed` with `Authorization: Bearer <admin_jwt>`.
   - Measured reset time during Phase 2 smoke validation: `~1.1s` (well under `<= 5 min` `NFR-014` target).
