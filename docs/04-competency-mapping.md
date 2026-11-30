# 04 — L5 QA Competency Mapping Matrix

**Document ID:** `TXN-QA-COMP-004`  
**Phase:** Phase 1 — Project Analysis and QA Planning  
**Purpose:** Map the seven required QA competency areas from the Master Instruction to concrete activities, deliverables, tools, and verifiable evidence in the TixNusa portfolio.

---

## 1. Competency Mapping Matrix

| # | Competency Area | Planned Activities | Expected Deliverables | Testing Tools | Required Evidence |
|---|---|---|---|---|---|
| **1** | **Manual Software Testing** | Execute `TC-001`–`TC-024` and `TC-041` (functional, boundary, negative, idempotency, expiration, late payment, audit, reset) against the live SUT; inspect DB state before/after each test. | Updated `TXN-QA-EL-005_Execution-Log.xlsx`, `TXN-QA-DR-008_Defect-Report.xlsx`, manual test evidence folders. | Browser, REST Client (`curl`/Postman/HTTP), SQLite/PostgreSQL CLI. | Screenshots (`ss-*.png`), API request/response JSON (`api-*.json`), `db-before.csv` / `db-after.csv`, `app.log`. |
| **2** | **Automated Software Testing** | Implement and run automated UI regression tests (`AUTO-001`–`AUTO-004`) and API integration/regression tests (`AUTO-005`–`AUTO-008`) aligned with `TC-003`, `TC-012`, `TC-016`, `TC-018`, `TC-022`–`TC-023`. | `tests/e2e/` (Playwright) & `tests/api/` scripts, automated test report. | Playwright (Chromium), Vitest/Supertest or Pytest. | Playwright HTML report, JUnit/JSON test results, CI/local run stdout logs (`evidence/automated/`). |
| **3** | **Software Security Testing** | Execute OWASP WSTG-guided tests (`SEC-001`–`SEC-008`): unauthenticated access, broken object-level authorization / IDOR (paying/cancelling/reading another user's booking or ticket), SQL/XSS injection, negative/overflow tampering, price/amount tampering, error-leakage checks. | `docs/security-test-report.md` + `tests/security/` scripts + defect entries if any fail. | Custom security test scripts, browser DevTools / `curl`, OWASP WSTG checklist. | Request/response transcripts, status codes, sanitized error proof, `evidence/security/`. |
| **4** | **Static Code Testing** | Run static linters, security SAST rules, and dependency vulnerability audits across SUT source code; perform structured code review of transaction/locking boundaries. | `docs/static-analysis-report.md`, linter/SAST configuration files. | ESLint + `eslint-plugin-security` (or Ruff + Bandit), `npm audit` / `pip-audit`. | Raw CLI/JSON outputs from linter, SAST scanner, and dependency audit (`evidence/static/`). |
| **5** | **Stress Testing** *(incl. Concurrency, Load & Spike)* | Run JMeter `Synchronizing Timer` concurrency tests (`TC-025`–`TC-036`, 20 repetitions each) in `unsafe` (repro) and `safe` modes; run Baseline (`TC-037`), Load (`TC-038`), Stress (`TC-039`), and Spike (`TC-040`) profiles with resource monitoring. | JMeter `.jmx` test plans, `docs/performance-concurrency-report.md`, populated `Run Konkurensi` sheet in `TXN-QA-EL-005_Execution-Log.xlsx`. | Apache JMeter, OS/process CPU & memory monitor, SQL invariant checker (`INV-01`–`INV-10`). | `.jtl` raw logs, JMeter HTML dashboards, `inv-check.csv` per run, CPU/RAM logs (`evidence/TC-025`..`TC-040/`). |
| **6** | **User Acceptance Testing (UAT)** | Execute end-to-end business-realistic UAT scenarios (`UAT-001`–`UAT-006`) via the web UI covering event browsing, seat reservation, checkout, cancellation, hold expiry UX, and admin event/seed management; record acceptance criteria & feedback. | `docs/uat-scenarios-and-signoff.md` with scenario results & usability observations. | Web browser (Chromium), seeded UAT personas. | Annotated UI screenshots, step-by-step UAT checklist, sign-off summary (`evidence/uat/`). |
| **7** | **System Testing** | Verify end-to-end integrated behavior across UI, REST API, Mock Payment Gateway, Background Expiry Worker, Audit Log, Exception Table, and Database (`TC-001`–`TC-041` + `INV-01`–`INV-10`). | Complete `TXN-QA-RTM-003b_RTM.xlsx` status, `docs/test-summary-report.md`. | Full local stack (UI + API + DB + Worker + Mock Gateway). | End-to-end trace logs correlating UI action -> API -> DB -> `audit_logs` -> `tickets`. |

---

## 2. Portfolio Traceability Commitment

Every artifact produced in Phases 2–5 will preserve traceability:
`Requirement (FR/NFR/BR)` ↔ `Risk (R-01..R-14)` ↔ `Test Case (TC-001..TC-041, SEC-*, AUTO-*, STAT-*, UAT-*)` ↔ `Execution Log` ↔ `Evidence Folder` ↔ `Defect Report (if failed)`.
