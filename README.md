# RuleForge | Evidence Gate

**Status:** Stage 1 deterministic core IMPLEMENTED (GitHub commit `b35dea8`); Stage 2 Firebase AI Logic integration APPROVED on 15/11/2026 but NOT IMPLEMENTED / NOT TESTED yet.  
**Competition:** #BuildHybridAI 2026 (Firebase)  
**Submission target:** 30 November 2026, 22:00 GMT (verify against the official rules before submission)  
**Development:** solo; browser-first (Web/Chrome)  
**Repository:** private while preparing; publication requires a separate decision and a pre-publication secrets review.

## Problem
Small support teams need to classify customer tickets consistently, including nuanced cases where labels overlap. A generic classifier may behave inconsistently when organisational policies change.

## Core mechanism
**Cloud proposes → Local executes → Evidence validates.**

1. A Firebase AI Logic cloud model proposes short task-specific classification rules using *diagnostic* errors.
2. A Firebase AI Logic on-device Gemini Nano model applies candidate rules to tickets.
3. A deterministic evidence gate compares candidate rules with the baseline on a *selection* set.
4. After a candidate is locked, it is assessed once on an untouched *final holdout* set.
5. Offline operation is a separate claim that must be demonstrated with real on-device calls, not a cloud fallback.

The cloud does **not** train or fine-tune Nano's weights; it optimises instructions. No improvement is claimed until measured.

## Proposed 30-second demonstration
Show a baseline result from a reproducible run, a cloud-proposed rule change, the evaluation decision, then a **live** on-device classification with explicit inference-source evidence. Historical metrics must be clearly labelled as recorded rather than live.

## Constraints
- Main laptop: Windows, 8 GB RAM; **do not assume local Nano is supported**.
- Occasionally available test desktop: 64 GB RAM, 16 GB VRAM (belongs to another person).
- No paid integrations or additional hardware in the initial proof of concept.
- Local inference must genuinely use **Firebase AI Logic**, not merely a direct Chrome Prompt API call.
- UI must disclose readiness, failures, cloud fallback, and the difference between demonstration traces and live execution.

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Decisions](docs/DECISIONS.md)
- [Research](docs/RESEARCH.md)
- [Test log](docs/TEST_LOG.md)
- [Next steps](docs/NEXT_STEPS.md)

## Current evidence
Stage 1 source is present: Vanilla TypeScript + Vite diagnostic UI, 60-ticket synthetic dataset, strict parser and deterministic Evidence Gate. Independent core adversarial tests passed 14/14; Claude Code reported laptop Vitest 16/16 and successful typecheck/build, without captured CI logs. There is **no Firebase integration, no real cloud/Nano inference, no deployment, and no verified on-device model version** yet. See `docs/TEST_LOG.md` for the evidence boundary.

## Collaboration
Claude Code + Opus executes the approved laptop implementation and its tests; ChatGPT prepares prompts, audits evidence and maintains project documentation; the owner approves new scopes, deployments, external disclosures and financial actions. Do not claim a test passed without reproducible logs.
