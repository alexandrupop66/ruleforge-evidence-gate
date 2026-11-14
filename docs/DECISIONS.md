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
