# RuleForge — setup and verification (Web / Chrome)

These instructions apply to the **final November 2026 RuleForge source**, not the obsolete Stage 1 ZIP. This is a local prototype; no publicly hosted demo or ready-to-use Firebase credentials are provided.

## 1. Requirements

- Node.js **22+** and npm (Chrome harness was exercised with Node.js 26).
- Modern desktop **Google Chrome** with built-in `LanguageModel` / Gemini Nano available, installed and supported by the device. The team exercised local inference with Chrome 158 on a supported desktop; this does not imply support for all Chrome installations.
- An authorised **Firebase web app** and **Firebase AI Logic** set up with the Gemini Developer API.
- **Firebase App Check** with reCAPTCHA Enterprise configuration for your app and allowed hostname. Configure App Check according to Firebase guidance.
- Network access for App Check and the optional cloud model step. No cloud fallback is used for local classification.

**No real personal or customer tickets are provided or needed.** The bundled application tickets are synthetic.

## 2. Install

On Windows PowerShell:

```powershell
git clone https://github.com/alexandrupop66/ruleforge-evidence-gate.git
Set-Location ruleforge-evidence-gate
node --version
npm.cmd --version
npm.cmd ci
```

If you are testing this **private release-preparation branch before it becomes the repository default**, run:

```powershell
git switch release/public-ready-20261129-preflight
```

Do not expect the current `main` to include this final UI until the repository owner explicitly changes the default/publishes the reviewed release.

## 3. Firebase configuration

Copy the example, then fill in **your own project values**:

```powershell
Copy-Item .env.example .env.local
```

The local-only `.env.local` requires:

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_APPCHECK_SITE_KEY=
VITE_CLOUD_MODEL=gemini-3.5-flash-lite
VITE_APPCHECK_DEBUG_TOKEN=
```

- Supply the actual Firebase web configuration and registered reCAPTCHA Enterprise site key (which is public browser configuration; it does **not** substitute for proper security controls).
- `gemini-3.5-flash-lite` is the cloud model used successfully in the archived run on 24 November 2026. Availability may vary by account/date. The source code default is `gemini-3.8-flash`, which was **not** the successful model in that run.
- For localhost development only, register an App Check debug token in **Firebase Console → App Check → Manage debug tokens** and place it in your local `.env.local`. When no pre-registered token is supplied, the SDK can generate one for registration on localhost. **Never publish or share the value.**
- The final UI calls `initFirebase` with the debug token only when `import.meta.env.DEV` is true. **Never rely on that guard as a substitute for inspecting the compiled assets before any public deployment.**
- The source repository contains only the empty template; no project-specific credentials are provided. Do not commit your `.env.local` file.

If you have not created an authorised Firebase project, you can still run unit and simulated browser tests without real Firebase requests.

## 4. Launch the application

```powershell
npm.cmd run dev
```

Open **http://localhost:5173/** in desktop Chrome, not the browser-simulation harness.

Before attempting local inference, check `chrome://on-device-internals` and availability of the browser's `LanguageModel` capability. Local support and initial download depend on hardware and Chrome settings. If unavailable, RuleForge stops and **does not** substitute cloud classification.

The live UI has four steps:

1. **Prepare on-device model:** requires direct user interaction.
2. **Run Nano diagnostic:** 15 synthetic ticket classifications; evidence source must be `ON_DEVICE`.
3. **Generate cloud candidates:** available **only if** the Nano diagnostic has at least one error. Cloud receives the current instruction plus authorised synthetic diagnostic error text, true label and wrong prediction.
4. **Run Evidence Gate:** locally compare candidates against the baseline on validation tickets and show the actual accept/reject result.

**A perfect diagnostic is a valid stopping condition.** Do not change tickets or rules to manufacture an error. Export actual evidence JSON where available.

For an older frozen benchmark runner, see [`experiments/independent-v1/README.md`](experiments/independent-v1/README.md). Its separate canonical synthetic input is **not provided in this repository** and should not be replaced with arbitrary examples; a historical run has already been completed. The untested holdout must not be presented as an outcome.

## 5. Reproduce code tests (no model access)

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

The browser harness needs **Chrome** and the development server. Leave `npm.cmd run dev` running in one terminal and in a second run:

```powershell
npm.cmd run test:browser
```

Open `http://localhost:5173/tests/browser/harness.html` to identify the dedicated **SIMULATION HARNESS**; it uses injected fake models and must **never** be shown as a real AI run.

The final UI release report recorded **106 unit tests and 90 simulated browser checks passing**, plus typecheck/build success. These are reports from local testing, **not** a new CI run on this branch.

## 6. Security and limitations

- `VITE_` variables are exposed to the client-side development environment and may be embedded by Vite in built JavaScript. **Never place privileged Firebase Admin keys, account passwords or private service credentials in these fields.**
- App Check debug tokens are for **local testing only**; they must not be included in public builds, evidence, screenshots or Git.
- Firebase App Check and provider configuration are required; using a random sample config from another project will not work.
- The final interface achieved **15/15 local Nano** and correctly skipped cloud and gate. The separate **24 November** experimental runner demonstrated real cloud proposals and rejection, with documented protocol limitations. Do not claim that the two tests were one end-to-end final-UI run.
- This is a research prototype, not a secured production decision system. A public browser demo/judge-accessible Firebase project has not been verified.

Refer to [README.md](README.md) for evidence and [docs/NANO_TEST_RUNBOOK.md](docs/NANO_TEST_RUNBOOK.md) for the earlier hardware runbook; the runbook contains **historical paths and version-specific instructions**, so prefer this SETUP for the current release.
