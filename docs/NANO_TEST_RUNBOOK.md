# Gemini Nano hardware test runbook (Theo's desktop, planned 21–22/11/2026)

Purpose: run the hardened Stage 2 hybrid loop with **real** Gemini Nano and **real** Firebase AI Logic. Record exactly what happens, including failures. Do not manufacture favourable results.

## 1. Code under test
- Branch `feature/stage2-firebase-ai-logic`, code commit **`b7f4c15ea718f6ff2cc2f2f63109e60f7bbe9e91`**.
- Later commits on the branch must be documentation-only. Check on the laptop before packaging (the command must print nothing):
  ```powershell
  git diff --stat b7f4c15 HEAD -- src tests index.html package.json package-lock.json tsconfig.json vite.config.ts
  ```
- The previous hardware run (owner-reported PASS for cloud + Nano) used **`64afbcf`**. That version fed *lexical* errors to the proposer and accepted cloud predictions in the gate, so its gate results are **not** comparable with this version.

## 2. Prerequisites (desktop)
| Item | Requirement | How to check |
|---|---|---|
| Browser | Desktop Google Chrome, same channel as the previous successful Nano run | `chrome://version` (record it) |
| Nano model | Already downloaded during the previous session | `chrome://on-device-internals` → model status; DevTools console on the app page: `await LanguageModel.availability()` should return `"available"` |
| Node.js / npm | Node 18+ (`node -v`) | Browser harness tests are not needed on the desktop |
| Network | Online (App Check + cloud step) | — |
| Firebase | Same Spark-plan project as before; no billing | Firebase Console |

If availability is `"downloadable"`, the model is not present. Downloading it is a decision for the owner on the day; record that it happened.

## 3. Install / update (shortest path)
On the **laptop**:
```powershell
cd C:\Users\alexa\Projects\RuleForge\ruleforge-evidence-gate
git archive --format=zip --prefix=ruleforge-evidence-gate/ -o "$HOME\Desktop\RuleForge-Test-b7f4c15.zip" b7f4c15
Get-FileHash "$HOME\Desktop\RuleForge-Test-b7f4c15.zip" -Algorithm SHA256   # record the hash
```
`git archive` contains no `.env.local`, `node_modules`, `dist` or `.git`. Transfer `.env.local` separately and privately (or reuse the copy already on the desktop from the previous `RuleForge-Test` folder).

On the **desktop**:
```powershell
Expand-Archive .\RuleForge-Test-b7f4c15.zip -DestinationPath C:\RuleForge-b7f4c15
Copy-Item <previous RuleForge-Test folder>\ruleforge-evidence-gate\.env.local C:\RuleForge-b7f4c15\ruleforge-evidence-gate\
cd C:\RuleForge-b7f4c15\ruleforge-evidence-gate
npm ci
npm test          # optional sanity check: expect 86 passed
npm run dev
```
Open **`http://localhost:5173/`** in Chrome.

## 4. Firebase / App Check configuration (names only, never values)
`.env.local` must define: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_APPCHECK_SITE_KEY` (reCAPTCHA **Enterprise** key that allows `localhost`), `VITE_CLOUD_MODEL`, `VITE_APPCHECK_DEBUG_TOKEN`.
- `VITE_CLOUD_MODEL=gemini-3.5-flash-lite`. This is the model verified on 15/11/2026; `gemini-3.8-flash` stalled, and the owner saw HTTP 503 for it in Cloud Metrics.
- The debug token must be registered under Firebase Console → App Check → Manage debug tokens. It is not machine-bound. Never paste it into chat, screenshots or Git.
- The debug token is only used by `npm run dev`. Production builds deliberately exclude it.

## 5. Pre-flight (30 seconds)
- The URL is `http://localhost:5173/` and **not** `/tests/browser/harness.html`.
- There is **no** red "SIMULATION HARNESS" banner.
- "Current execution source: `LOCAL_DETERMINISTIC`" is shown.
- The step table reads: 1 READY, 2 LOCKED, 3 LOCKED, 4 LOCKED.
- Open DevTools → Network (keep it open; filter `googleapis`).

## 6. Click sequence
| Click | Expected status | Record |
|---|---|---|
| **1. Prepare on-device model** | `COMPLETE — on-device model ready` (download progress if any) | duration; any error text |
| **2. Run Nano diagnostic** | `COMPLETE — x/15 correct, n error(s)`; badge `ON_DEVICE` | x, n, error ticket IDs |
| **Export diagnostic evidence (JSON)** | file `ruleforge-diagnostic-evidence-*.json` downloads | keep the file |
| **3. Generate cloud candidates** (only if n > 0) | `COMPLETE — k candidate(s)`; badge `IN_CLOUD` | k; candidate texts (screenshot) |
| **4. Run Evidence Gate** | `COMPLETE — p/k candidate(s) passed` | p; rejection reasons |
| **Export validation evidence (JSON)** | file `ruleforge-validation-evidence-*.json` | keep the file |

Expand "Per-ticket baseline vs candidate" for each candidate and take a screenshot.

## 7. If Nano makes zero diagnostic errors
Step 3 shows `NOT NEEDED — Nano made no diagnostic errors` and stays disabled. This is a **valid result**: the baseline instruction is already correct on the diagnostic split. Export the diagnostic evidence and record it. Do **not** edit tickets, prompts or labels to provoke errors. You may then run the P3 repeatability protocol (`docs/P3_PROTOCOL.md`).

## 8. Recording per-ticket improvements and regressions
From the validation export, for each `candidates[i]`:
- `gate.passed`, `gate.reasons`, `gate.macroF1Delta`, `gate.accuracyDelta`
- `changeSummary` (improved / regressed / unchangedCorrect / unchangedIncorrect / changedStillIncorrect)
- `tickets[]` where `outcome` is `IMPROVED` or `REGRESSED`: list their `ticketId`s

Log template (add to `docs/TEST_LOG.md`):
```
Candidate | Gate | ΔAcc | ΔMacro-F1 | Improved IDs | Regressed IDs | Invalid outputs | Reasons
```
Zero aggregate deltas do **not** mean identical predictions. Always inspect `tickets[]`.

## 9. Real hybrid inference vs simulation
| Signal | Real run | Simulation harness |
|---|---|---|
| Page | `http://localhost:5173/` | `/tests/browser/harness.html`, red SIMULATION banner |
| Export `runMode` | `REAL_FIREBASE` | `SIMULATION_HARNESS` |
| Per-prediction `source` | `ON_DEVICE` (SDK `inferenceSource === "on_device"`; anything else aborts the step) | `ON_DEVICE` from a fake, so use `runMode` |
| Candidate `provenance.model` | the configured cloud model | `harness-fake-model` |
| Network | Step 3 makes a `POST …firebasevertexai.googleapis.com…:generateContent`; steps 2 and 4 make **no** model request | none |

The app never substitutes cloud for Nano. A cloud-sourced prediction makes Step 2 or Step 4 fail with `SOURCE_MISMATCH`.

## 10. Stop conditions
- **Step 1 `UNAVAILABLE` or `FAILED`:** stop. Record `chrome://on-device-internals`, the Chrome version and the error text. Do not switch to cloud.
- **`SOURCE_MISMATCH` anywhere:** stop. The run produces no evidence. Record the message.
- **`ON_DEVICE_FAILED` in step 2 or 4:** retry the step once. If it fails again, stop and record.
- **Step 3 `INVALID_RESPONSE`:** retry once.
- **Step 3 `APP_CHECK_FAILED`, `API_NOT_ENABLED` or `QUOTA_OR_RATE_LIMIT`:** stop.
- **Any Firebase or Google Cloud prompt to enable billing or upgrade the plan:** stop. Never accept.
- **Holdout:** there is no holdout control. If any export contains a `HOLD-` ticket, stop and report it as a defect.

## 11. Evidence to bring back
Both JSON exports; screenshots of the step table, candidates and per-ticket tables; the `chrome://version` and `chrome://on-device-internals` model status; UTC start and end times; the ZIP SHA-256; the code commit `b7f4c15`; the Firebase SDK version (`firebase` 13.3.0 from the lockfile); and all error texts. Exported predictions do not include latency, so time each step manually.
