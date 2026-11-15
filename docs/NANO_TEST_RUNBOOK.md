# Gemini Nano hardware test runbook (Theo's desktop, planned 21–22/11/2026)

Purpose: run the hardened Stage 2 hybrid loop with **real** Gemini Nano and **real** Firebase AI Logic. Record exactly what happens, including failures. Do not manufacture favourable results.

## 1. Code under test
- Branch `feature/stage2-firebase-ai-logic`, code commit **`bcacbd2d40d61bdfcc3a999a9890207e7d141809`**. It supersedes `b7f4c15`, which left old evidence available after Step 1 was re-run.
- Later commits on the branch must be documentation-only. Check on the laptop before packaging (the command must print nothing):
  ```powershell
  git diff --stat bcacbd2 HEAD -- src tests index.html package.json package-lock.json tsconfig.json vite.config.ts
  ```
- The previous hardware run (owner-reported PASS for cloud + Nano) used **`64afbcf`**. That version fed *lexical* errors to the proposer and accepted cloud predictions in the gate, so its gate results are **not** comparable with this version.

## 2. Prerequisites (desktop)
| Item | Requirement | How to check |
|---|---|---|
| Existing installation | `E:\Proiect tata\ruleforge-evidence-gate` with its working `.env.local` | `Test-Path "E:\Proiect tata\ruleforge-evidence-gate\.env.local"` → `True` |
| Browser | The **same** desktop Chrome and **same Chrome profile** as the previous successful Nano run (not Incognito, Guest or a new profile) | `chrome://version` (record it) |
| Nano model | Already downloaded in that Chrome profile during the previous session | `chrome://on-device-internals` → model status; DevTools console on the app page: `await LanguageModel.availability()` should return `"available"` |
| Node.js / npm | Node 18+ (`node -v`) | Browser harness tests are not needed on the desktop |
| Network | Online (App Check + cloud step) | — |
| Firebase | Same Spark-plan project as before; no billing | Firebase Console |

The Nano model is stored in the Chrome profile, **not** in the app folder. Updating the app folder does not affect it. Do not clear Chrome site data or "on-device AI" storage.

If availability is `"downloadable"`, the model is no longer present. Downloading it again is a decision for the owner on the day; record that it happened.

## 3. Update the existing installation in place
On the **laptop** (creates a source-only ZIP: no `.env.local`, `node_modules`, `dist` or `.git`):
```powershell
cd C:\Users\alexa\Projects\RuleForge\ruleforge-evidence-gate
git archive --format=zip --prefix=ruleforge-evidence-gate/ -o "$HOME\Desktop\RuleForge-bcacbd2.zip" bcacbd2
Get-FileHash "$HOME\Desktop\RuleForge-bcacbd2.zip" -Algorithm SHA256   # record the hash
```
Copy `RuleForge-bcacbd2.zip` to the desktop, for example to `E:\Proiect tata\`.

On the **desktop**, in PowerShell. First stop any running `npm run dev` (Ctrl+C in its window).
```powershell
$App   = 'E:\Proiect tata\ruleforge-evidence-gate'
$Zip   = 'E:\Proiect tata\RuleForge-bcacbd2.zip'
$Stage = 'E:\Proiect tata\_ruleforge-update'

# 1. Safety copy of the private config, outside the app folder
Copy-Item "$App\.env.local" 'E:\Proiect tata\env.local.backup'

# 2. The ZIP hash must equal the value recorded on the laptop
Get-FileHash $Zip -Algorithm SHA256

# 3. Unpack into a separate staging folder
Expand-Archive $Zip -DestinationPath $Stage -Force

# 4. DRY RUN: list what would change. Lines marked "*EXTRA File" would be DELETED.
#    If any of them is not old RuleForge source (for example saved evidence, screenshots or notes), move it out of $App first.
robocopy "$Stage\ruleforge-evidence-gate" $App /MIR /XF .env.local /XD node_modules dist .git /L /NJH /NDL /NP

# 5. Apply. .env.local, node_modules, dist and .git are excluded: never overwritten, never deleted.
robocopy "$Stage\ruleforge-evidence-gate" $App /MIR /XF .env.local /XD node_modules dist .git /NJH /NDL /NP
# robocopy exit codes 0-7 mean success

# 6. Verify: both must print True
Test-Path "$App\.env.local"
Select-String -Path "$App\src\ui\stage2.ts" -SimpleMatch 'invalidates all evidence produced with the previous model' -Quiet

# 7. Install the exact locked dependencies, run the tests, start the app
cd $App
npm ci
npm test        # expect: Tests 86 passed (86)
npm run dev
```
After a successful run, delete `$Stage` and the ZIP. Keep `env.local.backup` until the session is over, then delete it, because it contains secrets.

*If `$App` is a Git checkout* (`Test-Path "$App\.git"` is `True`), use `git -C $App fetch origin` then `git -C $App checkout bcacbd2` instead of steps 3–5. `.env.local` is git-ignored and stays untouched.

Open **`http://localhost:5173/`** in the same Chrome profile.

## 4. Firebase / App Check configuration (names only, never values)
`.env.local` (already present on the desktop) defines:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_APPCHECK_SITE_KEY`
- `VITE_CLOUD_MODEL`
- `VITE_APPCHECK_DEBUG_TOKEN`

Notes:
- **App Check on localhost uses the registered debug token** (`VITE_APPCHECK_DEBUG_TOKEN`, registered under Firebase Console → App Check → Manage debug tokens). You do **not** need to add `localhost` to the reCAPTCHA Enterprise key's domains. `VITE_FIREBASE_APPCHECK_SITE_KEY` is still required because the app initialises App Check with it.
- The debug token is not machine-bound. Never paste it into chat, screenshots or Git. Only `npm run dev` uses it; production builds exclude it.
- `VITE_CLOUD_MODEL=gemini-3.5-flash-lite`. This is the model verified on 15/11/2026; `gemini-3.8-flash` stalled, and the owner saw HTTP 503 for it in Cloud Metrics.

## 5. Pre-flight (30 seconds)
- The URL is `http://localhost:5173/` and **not** `/tests/browser/harness.html`.
- There is **no** red "SIMULATION HARNESS" banner.
- "Current execution source: `LOCAL_DETERMINISTIC`" is shown.
- The step table reads: 1 READY, 2 LOCKED, 3 LOCKED, 4 LOCKED.
- `await LanguageModel.availability()` returns `"available"` in the DevTools console.
- Open DevTools → Network (keep it open; filter `googleapis`).

## 6. Click sequence
| Click | Expected status | Record |
|---|---|---|
| **1. Prepare on-device model** | `COMPLETE — on-device model ready` | duration; any error text |
| **2. Run Nano diagnostic** | `COMPLETE — x/15 correct, n error(s)`; badge `ON_DEVICE` | x, n, error ticket IDs |
| **Export diagnostic evidence (JSON)** | file `ruleforge-diagnostic-evidence-*.json` downloads | keep the file |
| **3. Generate cloud candidates** (only if n > 0) | `COMPLETE — k candidate(s)`; badge `IN_CLOUD` | k; candidate texts (screenshot) |
| **4. Run Evidence Gate** | `COMPLETE — p/k candidate(s) passed` | p; rejection reasons |
| **Export validation evidence (JSON)** | file `ruleforge-validation-evidence-*.json` | keep the file |

Expand "Per-ticket baseline vs candidate" for each candidate and take a screenshot.

**Re-running a step discards everything after it.** Clicking Step 1 again clears the diagnostic, candidates and gate results and requires a fresh Step 2. Export **before** re-running anything.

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
- **Step 3 `APP_CHECK_FAILED`, `API_NOT_ENABLED` or `QUOTA_OR_RATE_LIMIT`:** stop. For `APP_CHECK_FAILED`, check that the debug token in `.env.local` is still registered.
- **Any Firebase or Google Cloud prompt to enable billing or upgrade the plan:** stop. Never accept.
- **Holdout:** there is no holdout control. If any export contains a `HOLD-` ticket, stop and report it as a defect.
- **The update fails** (`npm ci` or `npm test` fails, or `.env.local` is missing): stop. Restore `.env.local` from `env.local.backup`, and report.

## 11. Evidence to bring back
Both JSON exports; screenshots of the step table, candidates and per-ticket tables; the `chrome://version` and `chrome://on-device-internals` model status; UTC start and end times; the ZIP SHA-256; the code commit `bcacbd2`; the Firebase SDK version (`firebase` 13.3.0 from the lockfile); and all error texts. Exported predictions do not include latency, so time each step manually.
