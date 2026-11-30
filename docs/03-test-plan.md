# 03 — Master Test Plan (Updated)

**Document ID:** `TXN-QA-TP-003` (v0.2 — Phase 1 Expanded)  
**Baseline Reference:** `references/03 – Test Plan TixNusa.docx` (v0.1 draft)  
**Standards Alignment:** Informed by ISTQB Foundation Level concepts, ISO/IEC/IEEE 29119 test documentation structure, ISO/IEC 25010 quality characteristics, and OWASP Web Security Testing Guide (WSTG) principles. *(Note: Referenced as methodological guidance; no formal certification is claimed.)*

---

## 1. Test Objectives and Scope

### 1.1 Objectives
Verify that TixNusa:
1. Enforces all functional requirements (`FR-001`–`FR-023`) and business rules (`BR-01`–`BR-14`).
2. Maintains zero overselling, zero negative inventory, and 100% booking/payment/ticket consistency (`INV-01`–`INV-10`) under concurrent, stress, and spike loads.
3. Meets baseline security hygiene (OWASP-aligned auth, authorization/IDOR, input validation, error handling) and static code quality standards.
4. Demonstrates practical end-to-end usability through User Acceptance Testing (UAT).

### 1.2 Scope
- **In Scope:**
  - All 20 original FRs + `FR-021`–`FR-023` (auth, admin/test-control, idempotency mismatch).
  - All 14 original NFRs + `NFR-015`–`NFR-017` (static quality, security baseline, UAT).
  - 7 competency areas: Manual, Automated, Security, Static Code, Stress/Concurrency, UAT, and System Testing.
- **Out of Scope:**
  - Real payment gateways, external email/SMS delivery, real ticketing platforms, production infrastructure, multi-node DB failover, cross-browser/mobile device matrix.

---

## 2. Test Approach, Levels, and Types

### 2.1 Risk-Based Testing Priorities
1. **Priority 1 — Critical (`R-01`, `R-02`, `R-03`, `R-06`):** Overselling, multiple active holds on 1 ticket, negative inventory, booking/payment mismatch. Tested first via manual boundary checks, 20x repeated JMeter concurrency runs, and SQL invariant checks.
2. **Priority 2 — High (`R-04`, `R-05`, `R-07`, `R-08`, `R-11`, `R-13`):** Lost updates, double release, payment-vs-expiry race, duplicate idempotency under concurrency, load/stress degradation, IDOR/broken access control.
3. **Priority 3 — Medium (`R-09`, `R-10`, `R-12`, `R-14`):** Duplicate tickets, `BR-13` violation, stale availability display, static code smells.

### 2.2 Test Levels & Types
| Test Type | Test Level | Method & Tool | Scope / IDs |
|---|---|---|---|
| **Static Code Testing** | Static | ESLint / Ruff + Bandit / `npm audit` | Backend & frontend source code (`STAT-001`–`STAT-004`) |
| **Manual Functional & System Testing** | System | Browser + REST client + SQLite/Postgres queries | `TC-001`–`TC-024`, `TC-041` (25 cases) |
| **Automated Regression Testing** | System (UI + API) | Playwright (UI) + Supertest/Pytest (API) | Critical user journeys (`AUTO-001`–`AUTO-008`) |
| **Software Security Testing** | System (API/UI) | OWASP WSTG-guided API & browser checks | Auth, IDOR, injection, rate/error handling (`SEC-001`–`SEC-008`) |
| **Concurrency Testing** | System | Apache JMeter (`Synchronizing Timer`, `R=20` runs) + SQL invariants | `TC-025`–`TC-036` (12 cases, mapped to `CT-01`–`CT-10`) |
| **Performance & Stress Testing** | System | Apache JMeter + OS resource monitor | `TC-037` (Baseline), `TC-038` (Load), `TC-039` (Stress), `TC-040` (Spike) |
| **User Acceptance Testing (UAT)** | Acceptance | Scenario-based walkthrough in browser UI | End-to-end buyer & admin scenarios (`UAT-001`–`UAT-006`) |

### 2.3 Concurrency Scenarios Mapping (`CT-01`–`CT-10`, closing missing `TXN-QA-RA-002`)
| CT ID | Scenario | Mapped Test Cases |
|---|---|---|
| **CT-01** | Last-ticket contention (`CAT-003`, stock 1) | `TC-025` |
| **CT-02** | Limited-stock single-unit contention (`CAT-004`, stock 5) | `TC-026` |
| **CT-03** | Multi-unit all-or-nothing contention (`qty=2` on stock 5) | `TC-027` |
| **CT-04** | Large-category over-demand (`CAT-001`, stock 100, 50x4) | `TC-028` |
| **CT-05** | Parallel reserve + pay end-to-end (`CAT-002`, stock 10) | `TC-029` |
| **CT-06** | Concurrent duplicate cancellations on same booking | `TC-030` |
| **CT-07** | Cancellation racing with hold expiration | `TC-031` |
| **CT-08** | Payment success racing with hold expiration (`BR-14`) | `TC-032` |
| **CT-09** | Concurrent idempotency (same key & different key on same booking) | `TC-033`, `TC-034`, `TC-035` |
| **CT-10** | Same-user concurrent reservations on same category (`BR-13`) | `TC-036` |

---

## 3. Test Environment & Test Data Strategy

- **Environment:** Isolated `localhost` Windows 11 workstation (Node.js v24.15.0, Python 3.11.9, OpenJDK 1.8.0_302). Hardware specs (CPU, RAM) will be recorded in `evidence/env-notes-YYYYMMDD.txt` at execution time.
- **Test Data:** Synthetic seed only (`EVT-001`, `EVT-002`, `CAT-001`–`CAT-004`, `USR-001`–`USR-200`, `ADMIN-001`).
- **Isolation & Reset:** Database is reset to clean seed before every test case and between concurrency repetitions (`NFR-014`).
- **No Fabrication Rule:** All test statuses remain `Not Run` until executed against the live SUT.

---

## 4. Entry, Exit, Suspension, and Resumption Criteria

### 4.1 Entry Criteria
- Phase 1 planning documents reviewed.
- SUT implemented, seeded, and passing smoke test (`GET /api/health` and `GET /api/events`).
- Static analysis tools, Playwright, and Apache JMeter installed and verified locally.
- Database reset script and `INV-01`–`INV-10` verification queries operational.

### 4.2 Exit Criteria
- `100%` of Critical and High priority test cases executed (`TC-001`–`TC-041`, `SEC-*`, `AUTO-*`, `UAT-*`, `STAT-*`).
- All concurrency repetitions (`TC-025`–`TC-036`) pass `INV-01`–`INV-10` in `CONCURRENCY_MODE=safe`.
- `0` open Critical or High defects without documented disposition.
- All executed tests have verifiable evidence stored under `evidence/` and logged in `TXN-QA-EL-005_Execution-Log.xlsx`.
- Final Test Summary Report completed with explicit local-environment validity boundaries.

### 4.3 Suspension & Resumption Criteria
- **Suspend** if smoke test fails, DB reset fails, or a blocker prevents `> 30%` of remaining tests.
- **Resume** after blocker fix, clean DB reset, and passing smoke test.

---

## 5. Implementation & Testing Roadmap

| Phase | Focus | Key Outputs |
|---|---|---|
| **Phase 1 (Current)** | Project Analysis & QA Planning | `docs/01`–`05` markdown specs & roadmap |
| **Phase 2** | SUT Implementation & Static Code Testing | TixNusa app + DB + Mock Gateway + Static analysis baseline |
| **Phase 3** | Manual, System & UAT Execution | Manual execution (`TC-001`–`TC-024`, `TC-041`), `UAT-001`–`UAT-006`, evidence & defect logs |
| **Phase 4** | Automated, Security, Concurrency & Stress Testing | Playwright/API suites, OWASP security suite, JMeter concurrency (`TC-025`–`TC-036`) & stress (`TC-037`–`TC-040`) |
| **Phase 5** | Defect Retesting, Final Summary & Portfolio Packaging | Regression verification, `Test Summary Report`, updated Excel workbooks & `README.md` |
