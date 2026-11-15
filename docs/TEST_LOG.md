# Test log

**Overall status:** see the dated sections below. The latest is *15/11/2026 — Addendum: Step 1 re-preparation fix (code commit `bcacbd2`)*. The table immediately below is the original pre-implementation test plan, kept unchanged for history.

| Test | Status | Required evidence |
|---|---|---|
| Chrome/browser compatibility on 8 GB laptop | NOT TESTED | Chrome version, GPU, free disk, `on-device-internals` |
| Chrome/browser compatibility on 64 GB desktop | NOT TESTED | Same diagnostics and reported model status |
| Correct Firebase AI Logic SDK setup | NOT TESTED | SDK version, callable configuration, controlled run |
| Single real on-device inference | NOT TESTED | Request and response with verified `inferenceSource` |
| Single real cloud inference | NOT TESTED | Request and response with verified `inferenceSource` |
| Offline on-device inference | NOT TESTED | Independent network-off test and fresh live result |
| Baseline ticket classification | NOT TESTED | Labels, dataset hash, inference traces |
| Cloud-proposed rule generation | NOT TESTED | Rule candidate, model, input provenance |
| Selection without holdout leakage | NOT TESTED | Split manifest, candidate-selection trace |
| Final holdout comparison | NOT TESTED | Locked candidate, reproducible results |
| Schema and failure handling | NOT TESTED | Wrong-label/timeout/unavailable-model cases |
| End-to-end UI and demo | NOT TESTED | Real browser recording on target build |
| Repo secrecy and submission accessibility | NOT TESTED | Explicit pre-publication and judging checks |

## Proposed reproducible experiment
Start with **60 synthetic tickets**, provisionally split into 15 diagnostic / 15 selection / 30 untouched final-holdout samples across four classes: `BILLING_DISPUTE`, `SUBSCRIPTION_CANCELLATION`, `TECHNICAL_OUTAGE`, `ACCOUNT_RECOVERY`.

1. Define ground-truth policy and independently inspect labels *before* testing.
2. Run local baseline on diagnostic and selection data.
3. Let cloud propose several compact rules using diagnostic errors only.
4. Select the best candidate from selection results with a prespecified metric.
5. Lock the candidate; test baseline and candidate **once** on the final holdout.
6. Report accuracy, macro-F1, per-class errors, schema failures, source verification and p50/p95 latency; log exceptions too.

*Sample size caution:* 30 holdout cases are only a small proof-of-concept sample. Do not market the result as statistically robust generalisation. A numerical improvement target may be proposed as a gate before testing, but is **not an official hackathon requirement**.

## Logging format for actual runs
Record UTC timestamp, code commit SHA, device specifications, browser and Firebase SDK versions, model identifiers if discoverable, test set checksum, rule version, per-example predictions, measured timings, failures and screenshots/video evidence links.

## Evidence policy
A mock, a recorded trace and a live inference must always be labelled differently. An offline test that silently used a cloud fallback is a failure, not a pass.


## 14/11/2026 — Stage 1 Gemini ZIP source audit

**Input:** `ruleforge-stage1.zip` (supplied by project owner; 12 files). SHA-256: `260bb68abfe461a47613296ae4313d5082420d954e691c2bdfa0d5d677d8a957`.

**Scope:** isolated inspection and independent adversarial test of Gemini-generated Stage 1 source. This is **not** a successful complete Vitest suite run and does not imply Firebase integration.

| Check | Result | Evidence |
|---|---|---|
| ZIP integrity and safe extraction | PASS | ZIP CRC check succeeded; all 12 paths extracted safely |
| Dataset structural checks | PASS | JSON contains 60 entries; split counts 15/15/30 and four recognised categories |
| TypeScript `src/` strict typecheck | PASS | Global `tsc` with ES2022, bundler module resolution and strict checks exited 0 |
| Declared `npm test` / Vitest suite | **NOT RUN** | Vitest dependency absent; offline `npm install` unavailable due uncached registry dependency, then `npm test` exited 127 (`vitest: not found`) |
| Adversarial case: conflicting raw vs parsed label | **FAIL** | Invalid `rawOutput: "I refuse"` with valid `parsedCategory` was counted as valid; invalid-output count 0 |
| Adversarial case: extra prediction outside dataset | **FAIL** | An extra ticketId `NOT_IN_SPLIT` was silently ignored |
| Adversarial case: comparing different ticket sets | **FAIL** | `runEvidenceGate` accepted a baseline from `DIAG` and candidate from `VAL` when ticket counts matched; no identity/provenance check |
| Real Firebase AI Logic inference | NOT TESTED | No Firebase SDK integration in archive |
| On-device Nano inference | NOT TESTED | Secondary desktop not used |

**Observed deterministic lexical example (not AI):** diagnostic split 12/15 correct (80% accuracy, macro-F1 0.809524); classified with `LOCAL_DETERMINISTIC`. It is **not** a Nano baseline, nor evidence of cloud improvement.

**Disposition:** HOLD Stage 1 source pending Gemini repair and re-audit. Do not merge the candidate into `main` as validated source. Obtain corrected complete ZIP and repeat typecheck, actual Vitest run in a suitable environment, adversarial regressions and file checks. Reproducible dependency resolution should include a lockfile.

*Note:* The general pre-existing project test table above remains NOT TESTED for Firebase, Nano and end-to-end product behaviour; this audit covers only the Stage 1 candidate code in an isolated working copy.


## 14/11/2026 — Stage 1 V2 independent audit

**Candidate archive:** `ruleforge-stage1-v2.zip`, SHA-256 `bcbfea9955fa14c0fbebb5e37e9b5dcec53d1d2d98ce3b898de19e22c107b86d` (13 files). Inspected in an isolated sandbox; candidate not committed as validated application code.

| Check | Result | Evidence / limitation |
|---|---|---|
| ZIP CRC + safe extraction | PASS | All 13 entries checked and extracted safely |
| Original dataset preserved | PASS | `src/data/tickets.json` byte-for-byte unchanged vs Stage 1; 60 unique IDs/texts, 15/15/30 split |
| Core evaluator TypeScript transpilation | PASS | Isolated `tsc --strict --target ES2022 --module CommonJS` on `src/core/evidenceGate.ts` and `types.ts` |
| Independent adversarial runtime checks | **9 PASS / 0 FAIL** | Contradictory parsed/raw labels; invalid raw counted; unexpected/missing/duplicate IDs; cross-split comparison; mutated labels/text; tie reject; real metric improvement accepted |
| Full project typecheck (`tsc --noEmit`) | BLOCKED | Test file cannot resolve `vitest` because dependencies were not installed |
| `npm ci --offline` | FAIL: environment | Missing cached Vitest tarball (`ENOTCACHED`) |
| `npm ci` online | FAIL: environment | DNS `EAI_AGAIN` on registry.npmjs.org |
| Vitest suite / Vite build | **NOT RUN** | Dependencies unavailable; no PASS claim |
| Lockfile completeness | **FAIL: inspection** | Supplied `package-lock.json` contains only root + three direct packages, omitting expected transitive dependency records; appears manually constructed and cannot be trusted as a reproducible dependency lock |
| Parser strictness | **FAIL: reproduced** | `parseCategoryOutput('{"category":"BILLING_DISPUTE","unexpected":"secret"}')` returns `BILLING_DISPUTE` although its documented contract says extra keys must be rejected |
| Firebase AI Logic / Nano | NOT IMPLEMENTED / NOT TESTED | Stage 1 intentionally has no Firebase dependency |

**Disposition:** Three original defects are demonstrably repaired, but **HOLD** application source merge pending a freshly npm-generated lockfile, parser contract correction with regression test, and an actual `npm ci && npm run typecheck && npm test && npm run build` run on an online environment. Repeat independent tests after repair. The existing tests have not been independently run using Vitest.

Note: This audit ran in an isolated environment with restricted npm registry access. Do not misattribute missing dependencies/DNS errors solely to the project's code. The lockfile's incomplete structure and parser acceptance were separately observed source defects.


## 14/11/2026 — Stage 1 V3 archive audit

**Delivered:** `ruleforge-stage1-v3.zip` from Claude Code, supplied by the project owner. SHA-256 `baec7783cf6a505705f97746c07ba59b821991fd6f6f2eb20ed29f589d6a5576`. ZIP integrity PASS, 13 project files, excluding `node_modules` and `dist`.

| Check | Status | Evidence and limitations |
|---|---|---|
| ZIP/contents | **PASS** | Archive CRC OK, path-safe extraction, 13 files |
| Regression against V2 | **PASS** | Only `src/core/evidenceGate.ts`, `tests/evidenceGate.test.ts` and `package-lock.json` changed; all other files match V2 byte-for-byte |
| Dataset preservation | **PASS** | `tickets.json` SHA-256 `ceb98024b51ec792d17ff227e745705bb6ee232aee3f8bd8e2762978935c3659`, identical to V2 |
| Lockfile structure | **PASS (structural only)** | npm lockfile v3, 93 package records (root + 92), nonroot integrity fields present; npm registry checks not possible here |
| Core TypeScript compile | **PASS** | Isolated strict `tsc` compilation of `types.ts` and `evidenceGate.ts` with ES2022 |
| Independent runtime checks | **14 PASS / 0 FAIL** | Parser valid/invalid shapes; extra fields; missing/duplicate/outside predictions; raw/parsed conflict; mutated cohort text/split; tie; regression gate; perfect-score baseline |
| Regression proof | **PASS** | V2 parser accepts `{"category":"BILLING_DISPUTE","extra":1}`; V3 rejects it; verified both with isolated compiled code |
| `npm ci --offline` | **BLOCKED by audit environment** | Registry tarball not cached (`ENOTCACHED`) |
| `npm ci` online | **BLOCKED by audit environment** | Registry DNS `EAI_AGAIN`; timeout; environment cannot fetch dependency tarballs |
| Full project `tsc -p tsconfig.json` | **NOT VERIFIED in audit environment** | Partial npm installation left missing `@types/estree`; unrelated to isolated successful core compilation |
| Official Vitest suite and Vite build | **NOT RUN independently** | Dependencies inaccessible to audit environment |
| Claude Code-reported laptop tests | **REPORTED, NOT INDEPENDENTLY WITNESSED** | Claude reported `npm ci` succeeded; typecheck PASS; `npm test` 16/16 PASS; `npm run build` PASS; raw terminal logs not attached |
| Setup documentation | **MINOR ISSUE** | `SETUP.md` still references V2 ZIP and `npm install`; recommend updating to V3 filename and `npm ci` for reproducibility |
| Firebase AI Logic / Nano integration | **NOT IMPLEMENTED / NOT TESTED** | Intentionally outside Stage 1 scope |

**Disposition:** V3 resolves the two previously reported source defects and passes the available independent core checks. Accept as **Stage 1 source candidate**, not as fully independently verified production build. Preserve the supplied ZIP and commit source only with a clear provenance/status note. The final laptop verification is `npm ci && npm run typecheck && npm test && npm run build` using Claude Code's actual logs. Fix the stale SETUP guidance while adding source files. Do not begin Firebase Stage 2 without separate approved scope.


## 15/11/2026 — Stage 2 (Firebase AI Logic hybrid loop) status after P1/P2 hardening

**Code under test:** branch `feature/stage2-firebase-ai-logic`, code commit `b7f4c15ea718f6ff2cc2f2f63109e60f7bbe9e91` (laptop, Windows 11, Node 24.19.0, Chrome 157.0.8103.52, `firebase` 13.3.0). Runbook for the next hardware session: `docs/NANO_TEST_RUNBOOK.md`. P3 protocol (not implemented): `docs/P3_PROTOCOL.md`.

Status vocabulary: **IMPLEMENTED** · **TESTED WITH FAKES** · **REAL CLOUD VERIFIED** · **REAL NANO VERIFIED ON THE PREVIOUS VERSION** · **NEW VERSION REQUIRES REAL HARDWARE RETEST**.

| Capability | Status | Evidence |
|---|---|---|
| Cloud proposer (`ONLY_IN_CLOUD`, strict JSON schema, `inferenceSource` check) | IMPLEMENTED · TESTED WITH FAKES · **REAL CLOUD VERIFIED** (on `64afbcf`) | 15/11/2026, laptop, external Chrome: `gemini-3.5-flash-lite` HTTP 200 in about 2.1 s; 2 schema-valid candidates; SDK-verified `in_cloud`. `gemini-3.8-flash`: request sent, no response in 100 s; owner reports HTTP 503 in Cloud Metrics. The cloud call path is unchanged since. |
| On-device executor (`ONLY_ON_DEVICE`, no cloud fallback) | IMPLEMENTED · TESTED WITH FAKES · **REAL NANO VERIFIED ON THE PREVIOUS VERSION** | Owner-reported run on Theo's desktop with `64afbcf` (ZIP `RuleForge-Test.zip`): cloud PASS, Nano `ON_DEVICE` PASS, Evidence Gate ran on 15 validation tickets, 2 cloud candidates both FAIL with Macro-F1 Δ 0 and accuracy Δ 0, holdout untouched. **Not witnessed by Claude Code; per-ticket predictions were not recorded** (that version had no per-ticket export). |
| P1: Nano diagnostic (15 diagnostic tickets) feeds the proposer; lexical errors excluded | IMPLEMENTED · TESTED WITH FAKES · **NEW VERSION REQUIRES REAL HARDWARE RETEST** | Unit tests plus browser harness S1–S5 and S8 |
| P2: per-ticket gate evidence and JSON exports (validation and diagnostic) | IMPLEMENTED · TESTED WITH FAKES · **NEW VERSION REQUIRES REAL HARDWARE RETEST** | Unit tests plus browser harness S1, S2, S9 and S13 |
| ON_DEVICE-only Evidence Gate (rejects IN_CLOUD, LOCAL_DETERMINISTIC, missing or mixed sources, incomplete cohorts) | IMPLEMENTED · TESTED WITH FAKES · **NEW VERSION REQUIRES REAL HARDWARE RETEST** | `tests/hardening.test.ts` |
| Holdout isolation (no code path reads the holdout) | IMPLEMENTED · TESTED WITH FAKES | `assertNoHoldoutContamination` at both boundaries; harness executor saw 0 non-diagnostic/validation tickets |
| Laptop Nano feasibility | NOT TESTED (no download, by instruction) | `LanguageModel.availability()` = `"downloadable"`; 7.8 GB RAM; Intel UHD integrated GPU, likely below published requirements |
| Offline on-device inference | NOT TESTED | Stage 3 scope |
| Final holdout comparison | NOT TESTED | Requires a locked candidate and separate authorisation |

### Laptop verification run (15/11/2026, commit `b7f4c15`)
| Command | Result |
|---|---|
| `npm ci` | exit 0 (npm warns that esbuild's postinstall script is pending approval) |
| `npm run typecheck` | exit 0 |
| `npm test` | **86 passed / 86**: Stage 1 `evidenceGate` 16, `stage2` 38, `p1p2` 15, `hardening` 17 (incl. the build-secrecy regression test) |
| `npm run build` | exit 0. Bundle contains no App Check debug token (checked including the sourcemap) and no harness code |
| `npm run test:browser` (dev server running) | **74 passed / 74** browser checks: 13 harness scenarios (fake models) plus a no-click load of the real page with 0 requests leaving localhost |

Browser harness scenarios (fakes only, `runMode: SIMULATION_HARNESS`):
- S1: happy path.
- S2: zero Nano errors.
- S3: wrong inference source.
- S4: mid-batch failure.
- S5: invalid output.
- S6: cloud invalid JSON.
- S7: cloud network failure.
- S8: diagnostic re-run invalidates downstream results.
- S9: failed gate re-run removes stale results and export.
- S10: failed candidate regeneration removes stale candidates and gate.
- S11: model unavailable.
- S12: initialisation failure.
- S13: regressing candidate.

**Not claimed:** no real Nano inference on `b7f4c15`; no real cloud call during these tests; no offline test.

### Defects found and fixed in this pass
1. **Gate accepted `IN_CLOUD` predictions as local evidence** (`selection.ts`). Now complete, in-order, all-`ON_DEVICE` batches over the full split are required.
2. **No diagnostic export without a selection.** Added a diagnostic-only export, including the zero-error case.
3. **Stale UI state:** a failed gate re-run left the old gate results and their export visible; a failed candidate regeneration left the old candidates marked done; there were no RUNNING or FAILED step states; exports stayed clickable while busy. Fixed: steps now show READY / RUNNING / COMPLETE / FAILED / UNAVAILABLE, and a re-run or failure discards everything derived from that step.
4. **Production build inlined every `VITE_*` value, including the App Check debug token** (present since `2f981e3`). `dist` was never committed or deployed. Fixed with explicit env keys and a dev-only token, plus a regression test.
5. **The workflow sat below the fold** (steps started at 987 px on a 768 px viewport). Stage 2 is now mounted under the dataset header (the steps end at 578 px).

### Known, not fixed (out of scope)
- `npm audit`: 4 high findings in runtime dependencies, all in `@firebase/firestore` / `@grpc/grpc-js`, which this app does not import, so Firestore is not in the bundle. 6 more are in dev tooling (vite, vitest, esbuild); the dev server binds to localhost only. Upgrades were deferred to avoid unrelated changes.
- Exports do not include per-prediction latency. Time steps manually (runbook §11).


## 15/11/2026 — Addendum: Step 1 re-preparation fix (code commit `bcacbd2`)

**Supersedes `b7f4c15` as the code under test.** Code commit `bcacbd2d40d61bdfcc3a999a9890207e7d141809`; the next hardware retest targets this commit (`docs/NANO_TEST_RUNBOOK.md`).

**Defect (found by independent GitHub audit; reproduced on the laptop):** re-running Step 1 ("Prepare on-device model") did not invalidate downstream evidence. After a completed workflow, a re-preparation (successful or failed) left the previous Nano diagnostic, cloud candidates, gate results and both JSON exports available, and Step 3 stayed usable on the old diagnostic. **Fix** (`src/ui/stage2.ts`): Step 1 now clears all downstream evidence, resets steps 2–4 and the source badge *before* preparing. A fresh Step 2 is then required before cloud generation.

| Check (laptop, fakes only) | Result |
|---|---|
| New browser scenarios S14 (successful re-preparation) and S15 (failed re-preparation) **before** the fix | 7 checks FAIL (defect reproduced) |
| `npm run typecheck` | exit 0 |
| `npm test` | **86 passed / 86** (Stage 1: 16) |
| `npm run test:browser` | **90 passed / 90** (15 harness scenarios plus a no-click real-page load; 0 requests left localhost) |
| `npm run build` | exit 0; App Check debug token absent from all `dist` files |
| Stage 1 files (`src/core`, `src/data`, `tests/evidenceGate.test.ts`) | unchanged |
| Runbook update procedure rehearsed on a fake `64afbcf` install | `robocopy` dry run listed only the extra user file; the real run kept `.env.local` byte-identical and `node_modules` intact; all 41 source files match `bcacbd2` |

**Documentation corrections:**
- The runbook now updates the existing desktop install at `E:\Proiect tata\ruleforge-evidence-gate` in place, preserving `.env.local` and the Chrome-profile Nano model.
- App Check on localhost relies on the registered debug token; localhost is not required in the reCAPTCHA Enterprise key's domains.
- The P3 procedure now performs exactly three diagnostic runs.

**Status:** real Nano on `bcacbd2` is still **NOT TESTED**. P3 is **PROPOSED / NOT EXECUTED**.
