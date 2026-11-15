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
