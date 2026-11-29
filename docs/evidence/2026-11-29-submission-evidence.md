# RuleForge — verified submission evidence archive (29 Nov 2026)

**Private archival checkpoint.** This document records actual evidence and methodological limitations. It does not claim public submission, deployment, or a fully exercised final UI. Do not merge or alter frozen experimental assets on the strength of this record.

## Immutable ZIP archived to Google Drive

- Filename: `RuleForge_SUBMISSION_EVIDENCE_2026-11-29.zip`
- Link: https://drive.google.com/file/d/1N2tnq4a0RweTAq6mRBjiYYEsgZ3hPMIh/view?usp=drivesdk
- Size: **258,062 bytes**
- SHA-256: `c1f87797586381ee42e9fbbcbab2e2dc1c2adc041526fd058c50a0e8b9e7dd02`
- Independently checked here: ZIP CRC integrity, **34/34 SHA-256 manifest entries match**; no unlisted or missing files. Original ZIP retained without overwriting any prior archives.
- Includes five original real-run JSON exports from 24 Nov, their redacted copies (identical bytes because no redactions were needed), benchmark and draft protocol files, **all 18 documented pieces of 29 Nov evidence** (including four actual UI screenshots), verification report/script, package secret scan, and submission/video guidance.
- No `.env` file appears. Additional independent scan found no usual Google API key, GitHub token, JWT or PEM private-key patterns; this is a bounded pattern check, not a general guarantee of no sensitive information.

## Historical real hybrid run — 24 Nov 2026, `independent-v1`

- Frozen synthetic benchmark: `RF-EDGE-20261122-V1`, SHA-256 `7b63b948004438fb6535acb00f6771dc509708d83ad43a425a18a2a5ec82852c`.
- Gemini Nano diagnostic: **14/15** with `ON_DEVICE` provenance, sole error `RF-ID06`.
- Firebase Cloud: `gemini-3.5-flash-lite`; one diagnostic error and two proposed candidates with `IN_CLOUD` provenance, according to exported records.
- Evidence Gate on validation: baseline **15/15**; both candidates **13/15**, 0 improved and 2 regressed cases each; both **REJECTED** in two repeat evaluations; final `NO_DEMONSTRATED_IMPROVEMENT`. `holdoutExecuted: false`.
- Candidate 2 regressed **different ticket IDs** between the two evaluations, so repeat measurements were not identical. The validation sets were the **same 15 tickets** in both runs, not independent cohorts.
- The five original JSON exports constitute the historical evidence. **There are no screenshots or recordings from 24 Nov.** Video must accurately show these as **archived exports**, not fake footage of a continuous live run.

### Protocol deviations and other limitations

- A first diagnostic was completed on 24 Nov at **18:30:31Z** and a second at **19:11:49Z**; cloud and both validations reference the second. The predictions were reported byte-equivalent for ticket labels/sources/raw outputs.
- Draft protocol required exactly one primary diagnostic; this requirement was **not met**.
- No documented independent human review of gold labels, despite runner acknowledgement. Do not claim human-reviewed labels.
- Protocol was a **draft**, not pre-registered.
- Synthetic 30-ticket diagnostic+validation set is small; original untouched holdout was **not executed**. No claim of generalisation or improvement.

## Final Theo UI — real local run 29 Nov 2026

- Four genuine screenshots, redacted network log and diagnostic export included in the package.
- Reported Nano **15/15**, all predictions `ON_DEVICE` in final UI.
- With zero diagnostic errors, cloud proposer and Evidence Gate did **not** run. Their final-UI end-to-end execution remains **INCONCLUSIVE**, despite the archived `independent-v1` demonstrating that path separately.
- Do not portray the 24 Nov historical cloud-and-gate run as having been executed through the final Theo UI.

## Video constraints

- Distinct provenance/date labels for every scene: **29 Nov final UI, real Nano run** versus **24 Nov archived `independent-v1` JSON exports**.
- Start quickly with `15/15 baseline → 13/15 candidates → REJECTED`; explain RuleForge's hybrid mechanism within the first 20–30 seconds.
- No scrolling, no fake ACCEPTED, no false sustained-accuracy-gain claims, no invented cloud execution in the final UI. Clearly identify historical exports, and show why candidates were rejected.
- Local render and independent video review still pending at this checkpoint. Publication and Devpost submission require the user's separate approval.

## Related preserved project checkpoints

- Complete final UI source/build/attribution and tests: https://drive.google.com/file/d/1TT0aFjh1MWNEgJwlOeMeNwnbSQg6v_A-/view?usp=drivesdk
- Historical standalone 24 Nov hybrid evidence archive: https://drive.google.com/file/d/1GQQ3Vml5bPCLCD-pngAZiE9-8ti1CURA/view
- Approved UX V2 archive: https://drive.google.com/file/d/1PnRfbEJeVX1zOo47XexTlEGggqWhOJBH/view?usp=drivesdk
- This checkpoint is on `archive/ruleforge-final-20261129-checkpoint` in the private `alexandrupop66/ruleforge-evidence-gate` repository. `main` was not changed.
