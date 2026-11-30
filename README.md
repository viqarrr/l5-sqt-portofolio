# TixNusa — Software Quality Assurance Portfolio

**TixNusa** is an end-to-end Software Quality Assurance (QA) case study centered on **concurrent ticket reservation, race condition prevention, inventory conservation, and booking/payment state consistency**. Rather than relying on theoretical documentation alone, the repository includes a working local System Under Test (SUT), formal `.docx` QA specifications & reports, `.xlsx` QA workbooks, automated/performance/security test suites, and reproducible execution evidence.

---

## 1. Business Context & Core Testing Challenge

When multiple users attempt to reserve the last remaining tickets simultaneously, non-atomic read-then-write logic can cause **overselling**, **negative inventory**, **double inventory release**, or **booking/payment state mismatches** (such as a late payment arriving after a reservation hold expires).

TixNusa models this domain with:
- Limited-stock ticket categories (including `CAT-003` with `total_quantity = 1` for last-ticket contention).
- Configurable reservation hold periods (`600s` default / `60s` test) and a background expiration worker.
- A configurable **Mock Payment Gateway** (`SUCCESS`, `FAILED`, `delayMs`) to test late-payment exceptions (`BR-14`).
- A controlled `CONCURRENCY_MODE=safe|unsafe` toggle (`OI-13`) to reproduce TOCTOU race failures and verify atomic transaction fixes.

---

## 2. System Architecture & Technology Stack

- **Backend API:** Node.js `v24.15.0` + Express (`app/src/`) — [TXN-QA-ARCH-002_System-Design-Specification.docx](docs/docx/TXN-QA-ARCH-002_System-Design-Specification.docx)
- **Database:** SQLite 3 (`node:sqlite`, WAL mode, foreign keys, `CHECK` constraints, partial unique indexes)
- **Frontend UI:** Server-served HTML5 / CSS / Vanilla JS with `data-testid` instrumentation (`app/public/`)
- **Testing & Analysis Tools:**
  - **Static Analysis:** ESLint `v9.39.5` + `eslint-plugin-security`, `npm audit`
  - **UI Automation & UAT:** Playwright Test (`@playwright/test`, Microsoft Edge channel)
  - **API Regression:** Node.js built-in test runner (`node --test`)
  - **Concurrency & Stress:** Portable Apache JMeter `.jmx` plans + Node.js barrier-synchronized HTTP harness + SQL invariant checker (`INV-01`–`INV-10`)
  - **CI:** GitHub Actions (`.github/workflows/qa-automation.yml`)

---

## 3. Seven QA Competency Areas Demonstrated

| Competency Area | Formal Reports (`.docx`) & Workbooks (`.xlsx`) | Evidence |
|---|---|---|
| **1. Manual Software Testing** | [test-cases.xlsx](docs/qa/test-cases.xlsx), [execution-log.xlsx](docs/qa/execution-log.xlsx), [TXN-QA-EXP-004_Exploratory-Testing-Report.docx](docs/docx/TXN-QA-EXP-004_Exploratory-Testing-Report.docx) | `evidence/manual/TC-001`–`024`, `041/`, `evidence/exploratory/` |
| **2. Automated Software Testing** | [TXN-QA-AUTO-006_Automation-Strategy-and-Report.docx](docs/docx/TXN-QA-AUTO-006_Automation-Strategy-and-Report.docx), [tixnusa.spec.js](tests/automation/e2e/tixnusa.spec.js), [api.spec.js](tests/automation/api/api.spec.js) | `evidence/automation/` |
| **3. Software Security Testing** | [TXN-QA-SEC-005_Security-Test-Plan-and-Report.docx](docs/docx/TXN-QA-SEC-005_Security-Test-Plan-and-Report.docx), [defect-report.xlsx](docs/qa/defect-report.xlsx) | `evidence/security/security-results.json` |
| **4. Static Code Testing** | [TXN-QA-STAT-005_Static-Testing-Plan-and-Report.docx](docs/docx/TXN-QA-STAT-005_Static-Testing-Plan-and-Report.docx), [TXN-QA-CR-005_Code-Review-Report.docx](docs/docx/TXN-QA-CR-005_Code-Review-Report.docx) | `evidence/static/` |
| **5. Stress & Concurrency Testing** | [TXN-QA-PERF-006_Performance-Test-Plan-and-Report.docx](docs/docx/TXN-QA-PERF-006_Performance-Test-Plan-and-Report.docx), [TXN-QA-CONC-006_Concurrency-Testing-Analysis.docx](docs/docx/TXN-QA-CONC-006_Concurrency-Testing-Analysis.docx) | `evidence/performance/` |
| **6. User Acceptance Testing** | [TXN-QA-UAT-007_UAT-Plan-and-Execution-Report.docx](docs/docx/TXN-QA-UAT-007_UAT-Plan-and-Execution-Report.docx), [uat-scenarios.xlsx](docs/qa/uat-scenarios.xlsx) | `evidence/uat/` |
| **7. System Testing** | [TXN-QA-SYS-004_System-Testing-Report.docx](docs/docx/TXN-QA-SYS-004_System-Testing-Report.docx), [rtm.xlsx](docs/qa/rtm.xlsx), [TXN-QA-TSR-008_Test-Summary-Report.docx](docs/docx/TXN-QA-TSR-008_Test-Summary-Report.docx) | `evidence/system/` |

Additional portfolio workbooks:
- [evidence-index.xlsx](docs/qa/evidence-index.xlsx) — Verified index of all 15 evidence categories.
- [repository-audit.xlsx](docs/qa/repository-audit.xlsx) — Final repository audit & 7-competency assessment matrix.
- [TXN-QA-REQ-002_Requirements-Specification.docx](docs/docx/TXN-QA-REQ-002_Requirements-Specification.docx) & [TXN-QA-TP-003_Test-Plan.docx](docs/docx/TXN-QA-TP-003_Test-Plan.docx).

Developer-facing technical references:
- [test-data.md](docs/qa/test-data.md) — Synthetic seed accounts, event inventory, and DB reset commands.
- [test-environment.md](docs/qa/test-environment.md) — Runtime stack, environment variables, and local isolation rules.

---

## 4. Actual Testing Metrics & Key Findings

- **Overall Execution ([execution-log.xlsx](docs/qa/execution-log.xlsx)):** `67 / 67` planned cases executed — **`66` Passed (`98.51%`), `1` Failed (`SEC-008`), `0` Blocked, `0` Not Run**.
- **Requirement Coverage ([rtm.xlsx](docs/qa/rtm.xlsx)):** `40 / 40` requirements (`23` FRs + `17` NFRs) mapped (`100%` coverage); `39` Pass (`97.50%`), `1` Fail (`NFR-016` due to `DEF-001`).
- **Concurrency (`TC-025`–`TC-036`):**
  - `CONCURRENCY_MODE=unsafe` (`TC-025` × 5): `9/10` concurrent threads crashed with `500` DB constraint errors per run.
  - `CONCURRENCY_MODE=safe` (`240` runs total): **`240 / 240` (`100%`) passed** with `0` oversells and `0` `INV-01`–`INV-10` violations.
- **Load, Stress & Spike (`TC-037`–`TC-040`):**
  - Baseline: `P95 = 133.74 ms` (`28.8 req/s`, `0%` unexpected errors).
  - Load (15 users): `P95 = 723.36 ms` (`84.0 req/s`, `0%` unexpected errors).
  - Stress (up to 80 users): `291.75 req/s`, `P95 = 376.49 ms`, `0` data corruption.
  - Spike (3 -> 60 -> 3 users): Burst `P95 = 2045.60 ms`, recovered to `16.39 ms` within 10s.
- **Verified Defect (`DEF-001`, Medium / P3, `Open`):** Missing defensive HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`) identified in `SEC-008`.

---

## 5. Setup & Reproducible Execution

```powershell
# 1. Install SUT dependencies & initialize deterministic seed
Set-Location app
npm.cmd install
npm.cmd run reset-db
npm.cmd run verify-invariants

# 2. Run static analysis
npm.cmd run lint

# 3. Start isolated local SUT (http://127.0.0.1:3000)
npm.cmd start
```

With the SUT running on `127.0.0.1:3000`:
```powershell
# API regression, Security, Concurrency, and Stress suites
node --test tests/automation/api/api.spec.js
node tests/security/run-security-tests.js
node tests/performance/run-concurrency.js
node tests/performance/run-load-stress.js

# Playwright UI E2E suite
Set-Location tests\automation
npx.cmd playwright test
```

---

## 6. Known Limitations

- Executed on a single local Windows 11 workstation (`i3-6006U @ 2.00GHz`, `7.9 GB RAM`); performance metrics are valid only for this local environment.
- Portable Apache JMeter `.jmx` plans are included, while local execution used the Node.js barrier-synchronized harness because JMeter is not installed locally.
- UAT was conducted as a **Simulated Stakeholder Review** (no external human participants).
- See [TXN-QA-TSR-008_Test-Summary-Report.docx](docs/docx/TXN-QA-TSR-008_Test-Summary-Report.docx) and [repository-audit.xlsx](docs/qa/repository-audit.xlsx) for full details.
