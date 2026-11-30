# TixNusa — Test Environment Specification

**Document ID:** `TXN-QA-ENV-004`  
**Version:** 1.0  
**Target SUT:** `tixnusa-sut@1.0.0`

---

## 1. Software & Runtime Stack

| Component | Version / Configuration | Notes |
|---|---|---|
| **Operating System** | Windows 11 (local isolated workstation) | Hardware CPU/RAM captured in `evidence/env-notes-YYYYMMDD.txt` per session |
| **Application Version** | `tixnusa-sut@1.0.0` (`app/src/server.js`) | Bound strictly to `127.0.0.1` |
| **Node.js Runtime** | `v24.15.0` | Uses built-in `node:sqlite` (`DatabaseSync`) |
| **Package Manager** | `npm.cmd` `11.12.1` | Use `npm.cmd` in PowerShell (execution policy blocks `npm.ps1`) |
| **Database** | SQLite 3 (WAL mode, `foreign_keys = ON`, `busy_timeout = 5000`) | File: `app/data/tixnusa.db` |
| **Java Runtime** | OpenJDK `1.8.0_302` | Required for Apache JMeter |
| **Python Runtime** | `3.11.9` | Used for QA spreadsheet/evidence tooling |
| **Browser** | Chromium (via Playwright) | Used for UI regression & UAT |

---

## 2. Environment Configuration Variables

| Variable | Production Default | Test Environment Default | Purpose |
|---|---|---|---|
| `PORT` | `3000` | `3000` | HTTP listen port on `127.0.0.1` |
| `HOLD_DURATION_SECONDS` | `600` (10 min) | `60` (1 min) | Reservation hold duration (`BR-05`, `OI-03`) |
| `EXPIRY_POLL_SECONDS` | `5` | `5` (or `1` for fast expiry tests) | Background expiry worker interval (`NFR-012`) |
| `CONCURRENCY_MODE` | `safe` | `safe` (or `unsafe` for race demo) | Toggles atomic locking vs TOCTOU demo (`OI-13`) |
| `MOCK_GATEWAY_OUTCOME` | `SUCCESS` | `SUCCESS` / `FAILED` | Default simulated payment gateway response |
| `MOCK_GATEWAY_DELAY_MS` | `0` | `0`–`65000` | Simulated gateway latency (`TC-020`, `TC-032`) |
| `DB_PATH` | `app/data/tixnusa.db` | `app/data/tixnusa.db` | Isolated local SQLite file |
| `LOG_PATH` | `app/logs/app.log` | `app/logs/app.log` | Structured JSON request/decision/error log |

---

## 3. Safety & Isolation Rules

- All tests execute strictly against `http://127.0.0.1:3000` with synthetic data only.
- Zero external network calls, zero real payment providers, and zero production ticketing platforms are contacted.
- Performance and stress metrics collected on this workstation are valid **only** for this local configuration and are never extrapolated as production capacity claims.
