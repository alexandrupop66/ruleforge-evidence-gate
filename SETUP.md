# RuleForge — Stage 1 Local Setup (Windows PowerShell)

Version: Stage 1 V3 (`ruleforge-stage1-v3.zip`)

## Prerequisites
- Node.js v18+ (v20+ LTS recommended) and `npm` installed.

## 1. Get the Source
Clone the repository, or extract the V3 archive:
```powershell
Expand-Archive -Path .\ruleforge-stage1-v3.zip -DestinationPath . -Force
Set-Location .\ruleforge-evidence-gate
```

## 2. Install Dependencies (reproducible, from package-lock.json)
```powershell
npm ci
```

## 3. Typecheck, Test and Build
```powershell
npm run typecheck
npm test
npm run build
```

## 4. Start the Local Development Server
```powershell
npm run dev
```
Open `http://localhost:5173` in Chrome to view the Stage 1 Diagnostic & Validation baseline output.

## Stage 2 — Firebase AI Logic (optional, needs your Firebase project)
1. Copy `.env.example` to `.env.local` (git-ignored) and fill in the Firebase web app values.
2. In Firebase Console: enable **Firebase AI Logic** with the **Gemini Developer API** (no billing / Spark plan only) and register **App Check** (reCAPTCHA Enterprise).
3. Run `npm run dev`, open `http://localhost:5173`, copy the App Check debug token printed in the browser console into Console > App Check > Manage debug tokens, and put it in `VITE_APPCHECK_DEBUG_TOKEN`. Never commit it. It is used only by the dev server and is excluded from `npm run build`.
4. Follow the four numbered steps on the page: **1** Prepare on-device model → **2** Run Nano diagnostic → **3** Generate cloud candidates → **4** Run Evidence Gate, then export the JSON evidence. Steps 1, 2 and 4 need desktop Chrome with Gemini Nano. Full procedure: `docs/NANO_TEST_RUNBOOK.md`.

## Browser tests without Firebase or Nano (simulation harness)
With `npm run dev` running, `npm run test:browser` (Node 22+, Chrome installed) drives `/tests/browser/harness.html` with fake models and checks the workflow states, exports and that no request leaves localhost. The harness page shows a red **SIMULATION HARNESS** banner, and its exports carry `runMode: "SIMULATION_HARNESS"`. It is never evidence of real inference.
