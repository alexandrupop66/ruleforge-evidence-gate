# P3 — Baseline repeatability and prediction variability (protocol only, NOT implemented)

**Status:** PROPOSED, NOT IMPLEMENTED, NOT EXECUTED. This protocol uses only the existing app (commit `b7f4c15`) and its JSON exports. It adds no code, no sampling changes and no new controls. Holdout data is never used.

## Why
The validation split has 15 tickets, so one changed prediction moves accuracy by 0.067. If Nano's predictions vary between identical runs, a gate delta of one or two tickets may be noise. P3 measures that noise before any gate result is trusted.

## Pre-registration (fix before running; do not change afterwards)
- Repeats: **R = 3** diagnostic runs and **R = 2** Evidence Gate runs.
- Same machine, same Chrome, same commit, same `.env.local`, same cloud candidates.
- Every run is reported, including failed ones. Nothing is discarded or cherry-picked.

## Procedure (desktop, real Nano)
1. Run Step 1. Then do Step 2 → **Export diagnostic evidence** three times (reload the page between runs and repeat Step 1). Save `diag-1.json`, `diag-2.json` and `diag-3.json`.
2. On the final page load, run Step 2 → Step 3 (once) → Step 4 → **Export validation evidence** (`val-1.json`). Without changing anything, click Step 4 again and export again (`val-2.json`). Step 4 re-runs both the baseline and the candidates, so baseline variability is directly visible.
3. Do not re-run Step 3 between gate repeats. Re-running Step 3 would replace the candidates.

## Measurements (from the exports, by hand or a later offline script)
| Metric | Source | Definition |
|---|---|---|
| Diagnostic per-ticket agreement | `diag-*.json` `tickets[].prediction.predicted` | share of the 15 tickets with the same label in all 3 runs |
| Diagnostic flip count | same | tickets whose label differs in any run |
| Diagnostic accuracy range | `metrics.accuracy` | max − min over runs |
| Baseline validation flips | `val-1/2.json` `candidates[0].tickets[].baseline.predicted` | tickets whose baseline label differs between the two gate runs |
| Candidate delta stability | `candidates[].gate.macroF1Delta`, `changeSummary` | per candidate, across `val-1` and `val-2` |
| Invalid-output rate | `metrics.invalidOutputCount` | per run |

## Proposed decision criteria
- **Baseline is repeatable** if diagnostic per-ticket agreement is ≥ 90% (at most 1 of 15 tickets flips) **and** at most 1 baseline validation ticket flips between the two gate runs.
- **A candidate counts as a real improvement** only if, in **every** gate repeat:
  - the gate passes (thresholds unchanged);
  - net per-ticket gain (improved − regressed) is ≥ 2;
  - the net gain is larger than the observed baseline validation flip count;
  - there are 0 invalid outputs and no per-class F1 drop.
- **Otherwise** report "no demonstrated improvement". Do not tune instructions against the validation results to change that verdict.
- A candidate that meets the criteria may later be locked for the **single** holdout evaluation. That needs separate authorisation and is not part of P3.

## Out of scope
Sampling-parameter changes, automated repeat runners, latency instrumentation and any holdout use.
