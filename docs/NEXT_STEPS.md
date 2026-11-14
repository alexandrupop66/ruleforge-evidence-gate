# Next steps and decision gates

**Project:** RuleForge | #BuildHybridAI 2026  
**Status:** CONDITIONAL GO / no application implementation authorised yet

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

## Stage 2: laptop implementation (separate scope authorisation required)
- [ ] Implement the smallest Firebase AI Logic cloud path and ticket-classification user journey on the owner's laptop.
- [ ] Keep the on-device adapter pluggable, with explicit readiness/error states and strict inference-source verification.
- [ ] Prepare deterministic metrics, labelled synthetic data, a diagnostic/selection/untouched holdout split and tests of non-AI logic.
- [ ] Record exact test boundaries; do not claim local or hybrid PASS while on-device inference has not been run.
- [ ] Do not configure paid services or publish the project without specific authorisation.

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
Gemini: design, propose code and tests when authorised. ChatGPT: prompt direction, independent audit, documentation and approved GitHub maintenance. Project owner: critical decisions and approvals for new builds/config changes, deployments, sensitive data exposure or costs.
