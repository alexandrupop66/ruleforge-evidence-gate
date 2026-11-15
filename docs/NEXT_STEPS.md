# Next steps and decision gates

**Project:** RuleForge | #BuildHybridAI 2026  
**Status (15/11/2026):** Stage 1 on `main` (b35dea8). Stage 2 (including P1/P2 and hardening) is implemented on `feature/stage2-firebase-ai-logic`, code commit `bcacbd2` (not merged). Cloud is verified for real; Nano was verified for real only on the previous version `64afbcf`; the new version needs a real hardware retest on 21–22/11/2026 (`docs/NANO_TEST_RUNBOOK.md`). Details: `docs/TEST_LOG.md`.

## Stage 0: preserve documentation
- [x] Use existing private repository; do not create another.
- [x] Establish core documentation and decision log.
- [x] Verify all six documentation files on GitHub (14/11/2026); commit history retained.
- [ ] Google Drive copy, only when accessible and explicitly needed; do not let connector setup block development.

## Stage 1: laptop-first preparation (no application build yet)
- [ ] On the owner's Windows 8 GB laptop, inspect Chrome version, available storage, browser/SDK prerequisites and project constraints; use read-only checks.
- [ ] Confirm current official Firebase AI Logic SDK APIs, supported cloud model and exact Web on-device pathway.
- [ ] Produce a minimal browser-first design, interface contract for local/cloud adapters, data schema and independent validation plan.
- [ ] Keep any unexecuted local AI flows explicitly labelled NOT TESTED; a mocked adapter is not evidence of on-device inference.
- [ ] Do not require the secondary desktop for this stage.

## Stage 2: laptop Firebase AI Logic integration (approved 15/11/2026; implemented, see TEST_LOG)
- [x] `ONLY_IN_CLOUD` proposer with strict schema and source verification. **REAL CLOUD VERIFIED** on 15/11/2026 with `gemini-3.5-flash-lite`. `gemini-3.8-flash` stalled (owner-observed HTTP 503), so the model is configurable via `VITE_CLOUD_MODEL`.
- [x] `ONLY_ON_DEVICE` adapter with readiness and error states and no cloud fallback. Real Nano verified on the previous version `64afbcf` (owner-reported); **`bcacbd2` requires a real hardware retest**.
- [x] Stage 1 evaluator, dataset and 15/15/30 split preserved (16 Stage 1 tests pass; `tickets.json` SHA-256 unchanged). Negative tests cover schema, failures, diagnostic-only exposure and source mismatch.
- [x] App Check (reCAPTCHA Enterprise plus localhost debug token). The debug token is git-ignored and, since `b7f4c15`, excluded from production builds.
- [x] Only no-billing resources used; nothing deployed; repository private.
- [x] P1: the proposer learns only from Nano's own diagnostic errors. P2: per-ticket gate evidence plus diagnostic and validation JSON exports. Hardening: ON_DEVICE-only gate and stale-state fixes.
- [ ] **21–22/11/2026: real hardware retest of `bcacbd2`** following `docs/NANO_TEST_RUNBOOK.md`; bring back both JSON exports.
- [ ] Optional, same session: P3 repeatability protocol (`docs/P3_PROTOCOL.md`; read-only, not implemented).

## Stage 3: dedicated desktop verification (later, scheduled as an occasional test)
- [ ] Only once the laptop-side implementation is ready, inspect `chrome://version`, `chrome://gpu`, `chrome://on-device-internals` on the 64 GB / 16 GB VRAM test desktop; record actual readiness.
- [ ] Verify a genuine `firebase/ai` ONLY_ON_DEVICE inference, its inferenceSource, and the required Nano model compatibility.
- [ ] Demonstrate a new local inference while offline; no cloud fallback can count.
- [ ] Run the frozen baseline/candidate evaluation, record measured timings and all failures, and judge GO/NO-GO against actual evidence.

## Stage 4: product finish and submission (separate later scope authorisation)
- [ ] Polish the single-screen, easy-to-follow browser demo, with visible inference origins and failure feedback.
- [ ] Film a genuine 20–30 second mechanism showcase; distinguish earlier recorded metrics from live actions.
- [ ] Run regression and negative tests on the delivered version, including unsupported hardware and cloud failure.
- [ ] Audit repository for secrets and licences before public release.
- [ ] Verify official rules, judge access, video, source and submission before 30/11/2026 22:00 GMT.

## Stop rules
Stop or redesign the proposed approach if genuine local Firebase inference cannot be achieved, the required on-device model cannot be established, or independent holdout evidence does not support the claimed benefit. Do not treat a proposed metric threshold as an achieved result.

## Operating roles
Claude Code + Opus: execute laptop build and run tests under approved scope. ChatGPT: prompt direction, independent audit, documentation and approved GitHub maintenance. Project owner: critical decisions and approvals for new builds/config changes, deployments, sensitive data exposure or costs.
