# 05 — Existing QA Documentation Review

**Document ID:** `TXN-QA-REV-005`  
**Phase:** Phase 1 — Project Analysis and QA Planning  
**Reviewed Artifacts:** All 8 files in `references/` against `PROJECT_BRIEF.md` and the Master Instruction.

---

## 1. Inventory of Existing Reference Artifacts

| File | Document ID / Version | Current State | Verdict |
|---|---|---|---|
| `01 – Ikhtisar Proyek TixNusa (Race Condition QA).docx` | `TXN-QA-PO-001` v0.3 | Draft; defines business flow, `OBJ-01`–`06`, `BR-01`–`14`, `FR-001`–`020`, `NFR-001`–`014`, seed data. | **Preserve core IDs**; resolve scope conflicts (admin & security). |
| `03 – Test Plan TixNusa.docx` | `TXN-QA-TP-003` v0.1 | Draft; defines risk-based strategy, JMeter/Playwright, 15-day schedule, entry/exit criteria. | **Preserve & expand** in `docs/03-test-plan.md` to cover all 7 competencies. |
| `03 – Requirement Traceability Matrix TixNusa.docx` | `TXN-QA-RTM-003b` v0.1 | Draft; maps `FR-001`–`020`, `NFR-001`–`014`, `BR-01`–`14`, `R-01`–`12` to `TC-001`–`TC-041`. | **Preserve**; add rows incrementally for `FR-021`–`023`, `NFR-015`–`017`, `R-13`–`14`, and new test IDs. |
| `04 – Dokumentasi Test Case TixNusa.docx` | `TXN-QA-TC-004` v0.1 | Draft; 41 test cases (`TC-001`–`TC-041`), all `Not Run`, `—` actual results. | **Preserve all 41 TCs** intact. |
| `TXN-QA-RTM-003b_RTM.xlsx` | Workbook (4 sheets) | `RTM`, `Peta Aturan Bisnis`, `Peta Risiko`, `Cakupan`; all 34 reqs `Not Run`. | **Reuse & extend** incrementally (do not recreate from scratch). |
| `TXN-QA-TC-004_Test-Cases.xlsx` | Workbook (2 sheets) | `Test Cases` (41 rows, `Not Run`), `Ringkasan` (25 Manual, 16 JMeter). | **Reuse & extend** incrementally. |
| `TXN-QA-EL-005_Execution-Log.xlsx` | Workbook (4 sheets) | `Execution Log` (41 rows, `Not Run`), `Ringkasan Eksekusi`, `Run Konkurensi` (240 pre-templated rows for `TC-025`–`TC-036` × 20 runs), `Panduan Bukti`. | **Reuse directly** during Phases 3–4 execution. |
| `TXN-QA-DR-008_Defect-Report.xlsx` | Workbook (4 sheets) | `Template`, `Contoh Hipotetis` (`DEF-H01`–`DEF-H03` clearly labeled hypothetical), `Defect Log` (0 real defects), `Panduan Severity`. | **Reuse directly**; keep hypothetical examples separate from real defects. |

---

## 2. Key Inconsistencies & Findings

1. **Missing `TXN-QA-RA-002` Source Document:**
   - *Finding:* Four existing documents (`TXN-QA-TP-003`, `TXN-QA-TC-004`, `TXN-QA-RTM-003b`, `TXN-QA-EL-005`) cite `TXN-QA-RA-002` for `INV-01`–`INV-10` and `CT-01`–`CT-10`, but that file is absent from `references/`. Only `R-01`–`R-12` appear in `TXN-QA-RTM-003b_RTM.xlsx` (`Peta Risiko`).
   - *Action:* Reconstructed and formally documented `INV-01`–`INV-10` in `docs/01-requirements-analysis.md` and `CT-01`–`CT-10` in `docs/03-test-plan.md`.
2. **Scope Contradictions (`PROJECT_BRIEF.md` & Master Instruction vs `TXN-QA-PO-001`):**
   - *Security Testing:* Excluded in `TXN-QA-PO-001` §5.2 and `TXN-QA-TP-003` §2, but **required** as Competency #3 in the Master Instruction.
   - *Admin Functionality:* Required in `PROJECT_BRIEF.md` §3 (*"Basic administrative functionality for managing events and test data"*), but excluded in `TXN-QA-PO-001` §5.2.
   - *Action:* Added `FR-021`, `FR-022`, `NFR-015`–`NFR-017`, `R-13`–`R-14`, and planned `SEC-*`, `STAT-*`, `AUTO-*`, `UAT-*` suites.
3. **Single-Test-Case Coverage on 5 Functional Requirements:**
   - *Finding:* In `TXN-QA-RTM-003b`, `FR-001`, `FR-009`, `FR-016`, `FR-019`, and `FR-020` each map to only 1 test case.
   - *Action:* Will add negative/edge coverage via `AUTO-*` and `SEC-*` suites (e.g., `FR-016` negative payment tampering, `FR-001` empty/invalid event queries) in Phase 4.
4. **Test-Case Execution Method & Competency Gaps:**
   - *Finding:* `TXN-QA-TC-004` only uses `Manual` (25) and `JMeter` (16), leaving Playwright (`AUTO-*`), Static Analysis (`STAT-*`), Security (`SEC-*`), and UAT (`UAT-*`) unnumbered.
   - *Action:* Preserve `TC-001`–`TC-041` untouched and append new ID series (`AUTO-001`–`008`, `SEC-001`–`008`, `STAT-001`–`004`, `UAT-001`–`006`) to the Excel workbooks when moving into execution phases.
5. **Minor Precondition / Seed Arithmetic Check:**
   - *Check:* `TC-008` uses `CAT-004` (seed stock `5`): Step 1 reserves `4` (remaining `1`), Step 2 requests `2` -> rejected (`reserved=4`, `available=1`). Arithmetic is valid.
   - *Check:* `TC-012` uses `CAT-001` (`250,000 × 2 = 500,000`), `TC-023` uses `CAT-001` (`250,000 × 1 = 250,000`). Arithmetic is valid.
   - *Check:* `TC-028` uses `CAT-001` (stock `100`, `50` threads × `qty 4 = 200` requested -> `25` succeed, `25` rejected). Arithmetic is valid.

---

## 3. Revision & Preservation Plan for Excel Workbooks

- **No files overwritten in Phase 1:** All 4 `.xlsx` files in `references/` remain unmodified in Phase 1, and all 41 test cases remain `Not Run`.
- **Incremental Updates in Later Phases:**
  - Copy or update workbooks in a dedicated `qa-records/` (or update `references/` with change-log notes) during Phases 3–5 while preserving `TC-001`–`TC-041`, `FR-001`–`FR-020`, `NFR-001`–`NFR-014`, `BR-01`–`BR-14`, and `R-01`–`R-12` verbatim.
  - Keep `Contoh Hipotetis` (`DEF-H01`–`DEF-H03`) in `TXN-QA-DR-008_Defect-Report.xlsx` strictly separated from `Defect Log`.
