# Test log

**Overall status: NOT TESTED**  
No tests of Firebase AI Logic, Gemini Nano, cloud model calls, accuracy, latency, offline execution, security or UI have been run or independently witnessed for this project.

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
