# Next steps and decision gates

**Project:** RuleForge | #BuildHybridAI 2026  
**Status:** CONDITIONAL GO / no application implementation authorised yet

## Stage 0: preserve documentation
- [x] Use existing private repository; do not create another.
- [x] Establish core documentation and decision log.
- [x] Verify all six documentation files on GitHub (14/11/2026); commit history retained.
- [ ] Google Drive copy, only when accessible and explicitly needed; do not let connector setup block development.

## Stage 1: read-only hardware readiness
- [ ] On each available machine, inspect `chrome://version`, `chrome://gpu`, `chrome://on-device-internals`, and free disk space.
- [ ] Record Chrome version, GPU/VRAM, eligibility, model availability and exact model identifier if shown.
- [ ] Separate 'model installed' from 'Firebase AI Logic inference succeeded'.
- [ ] Determine whether a documented Web path to the competition-required on-device model exists.
- [ ] Log any unknowns as INCONCLUSIVE, not PASS.

These are read-only checks; do not install packages or change flags just to produce a positive status.

## Stage 2: minimum real inference experiment (requires explicit build/configuration approval)
- [ ] Confirm current official SDK API and supported model IDs.
- [ ] Set up the smallest Firebase project and App Check configuration within authorised scope.
- [ ] Trigger one cloud call and one genuine on-device call through `firebase/ai` with source verification.
- [ ] Run a fresh on-device call while offline. Record failures and environment.
- [ ] Abort or revise if a model requirement or mandatory SDK capability is unavailable.

## Stage 3: evidence-gated experiment (after Stage 2 passes)
- [ ] Finalise the ticket taxonomy and labelled test fixture.
- [ ] Freeze diagnostic / selection / final holdout partitions.
- [ ] Collect a local baseline; generate rule candidates in cloud.
- [ ] Compare and select candidates without exposing the holdout.
- [ ] Run a single final evaluation and publish accurate metrics and limitations.
- [ ] Decide GO / CONDITIONAL GO / NO-GO from reproducible evidence.

## Stage 4: product and submission (requires later scope approval)
- [ ] Create a focused, accessible, no-scroll-where-practical Web demo, with visible local/cloud status and errors.
- [ ] Make a credible 20–30 second hook; leave room for the full required submission video.
- [ ] Validate on the actual delivered commit, including offline, unsupported hardware and cloud outage cases.
- [ ] Audit repository before public release: secrets, debug tokens, licences and data.
- [ ] Check organiser rules, judged access, video, source and final submission before 30/11/2026 22:00 GMT.

## Stop rules
Stop or redesign the proposed approach if genuine local Firebase inference cannot be achieved, the required on-device model cannot be established, or independent holdout evidence does not support the claimed benefit. Do not treat a proposed metric threshold as an achieved result.

## Operating roles
Gemini: design, propose code and tests when authorised. ChatGPT: prompt direction, independent audit, documentation and approved GitHub maintenance. Project owner: critical decisions and approvals for new builds/config changes, deployments, sensitive data exposure or costs.
