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
