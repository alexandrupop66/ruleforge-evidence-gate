# RuleForge — genuine Gemini Nano diagnostic evidence, 22/11/2026

## Provenance and status
- Competition: #BuildHybridAI 2026
- Source code tested: `bcacbd2d40d61bdfcc3a999a9890207e7d141809`, branch `feature/stage2-firebase-ai-logic`; code not modified by this evidence commit
- Execution: Theo's desktop, Chrome, Firebase AI Logic; each exported file reports `runMode: REAL_FIREBASE` and `source: ON_DEVICE` for all 15 diagnostic predictions
- Dataset: diagnostic split, 15 tickets; fingerprint `fnv64:b61e3d82b004cdc5:n=15`
- Evidence: three owner-uploaded original JSON exports, preserved alongside this report
- Validation split: not evaluated in this session; holdout: untouched

## Outcomes (all runs, no selective exclusion)

| Run | Completed at (UTC) | Correct | Accuracy | Macro-F1 | Invalid outputs | Error IDs |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 2026-11-22T17:34:54.739Z | 15/15 | 100.00% | 1.000000 | 0 | none |
| 2 | 2026-11-22T17:39:03.120Z | 14/15 | 93.33% | 0.936508 | 0 | DIAG-03 |
| 3 | 2026-11-22T17:41:10.147Z | 15/15 | 100.00% | 1.000000 | 0 | none |

- Exact per-ticket agreement across all three runs: **14/15 (93.33%)**.
- Unstable ticket IDs: **DIAG-03**.
- `DIAG-03`: run 1 `BILLING_DISPUTE` (correct), run 2 `TECHNICAL_OUTAGE` (wrong), run 3 `BILLING_DISPUTE` (correct).
- Diagnostic accuracy range: **6.67 percentage points**.
- The diagnostic repeatability component meets the proposed ≥90% agreement criterion.
- The final diagnostic run had **zero errors**. Per `docs/P3_PROTOCOL.md`, no cloud candidates were generated and neither of the planned two validation gate repeats could run.
- **P3 overall: INCONCLUSIVE on candidate improvement and validation repeatability.** A perfect diagnostic run is not evidence of an improved rule.

## Experimental limitations
- Run 1 was obtained before explicit approval to execute P3; it was subsequently designated run 1. The three-run protocol was not fully pre-registered before that initial observation.
- A 15-ticket synthetic diagnostic split is small and may have a ceiling effect.
- The exported execution labels and model provenance are application-generated assertions supported by the observed live session, not an external independent attestation of hardware.
- These results neither claim model retraining nor performance improvement.
- No holdout inference, source-code change, deployment, billing action or cloud candidate generation occurred during these three diagnostic runs.

## Source artifacts
1. `ruleforge-diagnostic-evidence-2026-11-22T17-35-57-898Z.json` (5132 bytes)
2. `ruleforge-diagnostic-evidence-2026-11-22T17-39-32-076Z.json` (5192 bytes)
3. `ruleforge-diagnostic-evidence-2026-11-22T17-41-14-682Z.json` (5132 bytes)

Store these raw files unchanged. Do not rename failed runs as successes or rerun until a desired label appears.
