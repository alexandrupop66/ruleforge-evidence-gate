# Architecture

> **Implementation status (15/11/2026):** components 1–4 below are implemented on `feature/stage2-firebase-ai-logic` (code commit `bcacbd2`). Code map:
> - `src/ai/cloudProposer.ts`: cloud proposer.
> - `src/ai/onDeviceClassifier.ts`: on-device classifier.
> - `src/ai/diagnostic.ts`: Nano diagnostic run.
> - `src/ai/selection.ts`: ON_DEVICE-only Evidence Gate selection and per-ticket evidence.
> - `src/core/evidenceGate.ts`: deterministic metrics (unchanged since Stage 1).
> - `src/ai/evidenceExport.ts`: JSON exports.
> - `src/ui/stage2.ts`: four-step UI.
>
> The local baseline in the data flow is Gemini Nano. The Stage 1 lexical classifier is display-only. Verification status is in `docs/TEST_LOG.md`. Offline execution and the holdout comparison are not yet tested. The text below is the original design.

## Purpose
Demonstrate an evidence-gated cycle in which cloud inference improves **instructions** for a local support-ticket classifier. Improvement must be empirically demonstrated; an attractive mock-up is insufficient.

## Proposed components
1. **Web/Chrome client:** a simple interface for ticket samples, rule differences, classification results and evidence.
2. **Firebase AI Logic cloud proposer:** a model accessed with `InferenceMode.ONLY_IN_CLOUD` proposes a concise rule candidate based only on authorised diagnostic examples. Exact supported model ID, access tier and SDK version require fresh verification before implementation.
3. **Firebase AI Logic on-device classifier:** a Gemini Nano execution path accessed with `InferenceMode.ONLY_ON_DEVICE`. Structured output is attempted only if supported by the installed SDK and local model. Log `response.inferenceSource` using the SDK's documented values/constants.
4. **Deterministic evidence gate:** conventional program logic calculates accuracy, macro-F1, confusion matrix, schema failure rate and per-ticket latency against labelled datasets. It does **not** use an LLM to judge its own success.
5. **Local version history:** initially in application state; persistent browser storage can be considered *after* the technical proof. Firebase Firestore and Remote Config are not required for the first experiment.

## Data flow
```text
Labelled diagnostic examples -> local classifier (baseline)
Misclassification patterns -> Firebase AI Logic cloud -> candidate rules
Candidate rules -> local classifier on selection data -> metric-based selection
Locked candidate + baseline -> untouched holdout -> final evidence
```

## Data isolation
- **Diagnostic/train:** available to cloud proposer.
- **Selection/validation:** used to choose between candidates, not for final claims.
- **Final holdout:** unseen during rule design and candidate selection; run only after locking the candidate.
- Use fictional or synthetic support requests. A fixed, independently checked label rubric is needed to avoid measuring circular agreement.

## Offline boundary
The cloud proposer needs connectivity. To establish offline local execution: complete cloud work while online, make the rule accessible locally, intentionally disconnect, perform a *fresh* on-device inference and record evidence. Synchronisation cannot occur while disconnected. Browser model readiness is not proof of actual offline inference.

## Hardware and environment risks
The primary Windows laptop has 8 GB RAM and must not be presumed compatible with local Nano. A separate 64 GB RAM / 16 GB VRAM desktop is available only for occasional verification. Readiness must be measured on the actual devices. Chrome version, GPU conditions, free disk space and on-device model identity must be verified using current official guidance.

## Security
Use Firebase App Check when required, minimise exposure of content, avoid storing credentials in code, and give cloud calls only data explicitly authorised for transfer. The browser must never possess privileged Firebase Admin/Remote Config publishing credentials. Fail closed on unverified inference source, invalid labels or unavailable local models rather than silently treating cloud fallback as an on-device success.

## Non-goals for the initial proof
No background capture of emails, paid integrations, automatic rule publishing, multi-agent orchestration, production analytics or broad app framework. Build authorisation remains separate from documentation.
