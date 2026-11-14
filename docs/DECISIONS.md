# Decision log

Use `PROPOSED`, `APPROVED`, `IMPLEMENTED`, `TESTED` and `REJECTED` precisely. Only evidence supports advancement to `TESTED`.

| Date (UK) | Decision | Status | Rationale |
|---|---|---|---|
| 14/11/2026 | Select RuleForge over eight other concepts | APPROVED concept / CONDITIONAL GO technically | Most direct necessity for genuine local + cloud inference; meaningful measurement possible |
| 14/11/2026 | Focus on support-ticket classification | PROPOSED scope | Concrete beneficiary and repeatable synthetic test data |
| 14/11/2026 | Core cycle: cloud proposes, local executes, deterministic evidence validates | PROPOSED architecture | Distinguishes the project from generic fallback wrappers |
| 14/11/2026 | Use Firebase AI Logic for both inference routes | REQUIRED / NOT TESTED | Competition requirement; no substitution with raw browser AI calls |
| 14/11/2026 | Use diagnostic, selection and locked final-holdout partitions | PROPOSED experiment | Prevents candidate selection on the claimed final test set |
| 14/11/2026 | Remove Remote Config publishing from the proof of concept | APPROVED scope decision | Privileged publishing is not a client-side operation and adds avoidable complexity |
| 14/11/2026 | Defer Firestore and permanent cloud storage | APPROVED scope decision | Unnecessary for testing the central mechanism |
| 14/11/2026 | Do not claim prompt changes train Nano weights | APPROVED terminology | The cloud changes instructions, not model parameters |
| 14/11/2026 | Keep GitHub repository private during early work | APPROVED / IMPLEMENTED | Repository exists; publication is a later explicit step |
| 14/11/2026 | Gemini proposes and builds when authorised; ChatGPT audits and documents | APPROVED workflow | Separate execution claims from independent review |

## Rejected or deferred approaches
- Generic AI chatbots and simple summarisation: weak differentiation.
- Pure privacy-redaction + cloud analysis as the full concept: AI often decorative or redundant.
- FlowRewind as main entry: much form recovery is deterministic, cloud alone could do it.
- Unverified accuracy jumps and fixed demo timings: cannot be presented as achieved results.
- Automatic Remote Config promotion from the public Web client: inappropriate privilege boundary.
- A fallback cloud response as evidence of on-device execution: invalid.

## Open decisions
- Exact supported cloud model and JS SDK versions.
- Whether Chrome's available Web model satisfies the competition's model-specific requirement.
- Acceptance thresholds after one pilot benchmark (choose before final holdout test).
- Whether the 8 GB laptop can do any real local inference via a compatible GPU.
- Final competition licence, repository visibility and submission checklist.

## 14/11/2026 — Laptop-first plan review (RuleForge(4).docx)

**Status:** DESIGN REVIEWED / NOT IMPLEMENTED / NOT TESTED.

- **Accepted as proposed:** small Vanilla TypeScript + Vite Web app, `ProposerService`, replaceable `ExecutorAdapter`, deterministic `EvidenceGate`, 15/15/30 diagnostic/selection/final-holdout PoC split, no dependency on the test desktop for daily work.
- **Correction: no calibrated fake uplift.** A deterministic simulation may exercise UI and error states, but must not be engineered to create a favourable baseline-to-candidate score improvement or presented as empirical AI accuracy.
- **Correction: holdout integrity.** Use diagnostic cases for rule proposals, validation cases to choose the candidate, and the locked holdout once for final reporting. No further tuning against the same holdout.
- **Correction: demo evidence.** Recorded metric summaries must be labelled as historical/reproducible; a live on-device call must be independently identifiable and cannot be substituted with a mock or cloud fallback.
- **Clarification: source types.** The SDK uses `InferenceSource.ON_DEVICE` / `InferenceSource.IN_CLOUD` with underlying lowercase values; `MOCK_SIMULATION` is an application-local status, not an SDK inference source.
- **Build boundary:** first scaffold and testable pure evaluator are proposed only. No application code or Firebase configuration has been approved or executed in this review.

Official references: https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options ; https://firebase.google.com/docs/ai-logic/models .
