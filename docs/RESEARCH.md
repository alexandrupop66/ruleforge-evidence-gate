# Research and verification ledger

**Status:** preliminary research summary from the November 2026 concept reviews. This document records leads, not a claim that external sources were exhaustively verified at the time of this commit.

## Primary references
- [Official hackathon rules](https://firebasehybridaihackathon.devpost.com/rules)
- [Hackathon homepage](https://firebasehybridaihackathon.devpost.com/)
- [Firebase AI Logic documentation](https://firebase.google.com/docs/ai-logic)
- [Firebase hybrid inference for Web](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)
- [Firebase AI Logic JavaScript API reference](https://firebase.google.com/docs/reference/js/ai)
- [Firebase supported model information](https://firebase.google.com/docs/ai-logic/models)
- [Chrome built-in AI documentation](https://developer.chrome.com/docs/ai/)

## Competition requirements to verify immediately before implementation / submission
- UK solo eligibility, permitted development and mandatory use of Firebase AI Logic.
- Whether a particular Gemini Nano generation is mandatory or merely described as supported.
- Whether the combined on-device/cloud workflow, App Check and chosen cloud backend satisfy the rules.
- Four judging criteria and exact weighting.
- Deadline: working assumption 30/11/2026, 22:00 GMT; reconfirm on official page.
- Public repository, accepted open-source licence, submission fields and video format/duration.
- How judges without compatible on-device hardware can inspect the entry without confusing a replay or fallback with the real demo.

## Technical uncertainties (DO NOT mark verified from a plan alone)
1. Actual model accessible in Chrome on the test desktop and supported path through `firebase/ai`.
2. Valid SDK versions and exact signatures for `InferenceMode`, structured on-device output, `inferenceSource` and App Check.
3. Free-tier availability and lifecycle of any specific cloud model: proposed IDs in previous AI reports changed and should not be treated as final.
4. Chrome activation requirements and device RAM/VRAM/free-space thresholds.
5. Performance and reliability on the actual test hardware.

## Competitive landscape
- [DSPy](https://github.com/stanfordnlp/dspy): a substantive existing approach to programmatic prompt optimisation. **RuleForge cannot claim prompt optimisation itself is novel.**
- A November research report named `pkcpkc/prompt-better`, `LocalMode-AI/LocalMode` and `Codelectus`. Verify repo URLs, code and actual feature overlap independently before including them in public originality claims.
- Competing approaches include cloud teachers improving local student prompts, browser-local AI with cloud fallbacks and human-authored rule sets.

## Proposed distinction, to be demonstrated
A compact browser-native loop using Firebase AI Logic for both inference paths, with an independent deterministic test gate that rejects candidate instructions if they do not improve the local classifier on separately labelled cases. This is a **hypothesis about differentiation**, not proven uniqueness.

## Documentation integrity
Cite exact docs and versions when coding. Do not turn Gemini's asserted `PASS` labels, hypothetical metrics or screenshots into claims of verified system behaviour.
