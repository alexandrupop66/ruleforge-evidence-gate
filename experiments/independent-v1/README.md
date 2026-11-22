# RuleForge | Independent Benchmark Runner V1

**Status:** Implemented on isolated branch. Not yet typechecked or unit-tested in a complete local checkout. No real inference executed.
**Branch:** experiment/independent-benchmark-v1-20261122.
**Source base:** bcacbd2d40d61bdfcc3a999a9890207e7d141809.
**Benchmark:** RF-EDGE-20261122-V1. The original 60-ticket dataset, its 30-ticket holdout and original gate thresholds are not modified.

## Boundaries

The runner is a separate Vite development entrypoint:

http://localhost:5173/experiments/independent-v1/

It reuses the existing OnDeviceClassifier, CloudRuleProposer, deterministic Evidence Gate, error-list provenance registry, strict parser, inference-source enforcement, and evidence exporters. Two backwards-compatible optional cohort-ID arguments in the diagnostic and selection functions preserve the default original cohort for existing users. No code alters the original dataset or core evidence gate. The experimental entrypoint has no fake model route and is not part of the production Vite index build.

The runner requires the user to select the original SHA-256-matched benchmark JSON. The canonical synthetic data remain in the previously prepared ZIP, not in this repository branch. Importing different ticket texts or labels fails validation.

## Original benchmark source

Extract RuleForge_Independent_Benchmark_2026-11-22_v1.zip; keep all three original files and their original SHA-256 manifest. The exact checksum for benchmark_tickets_v1.json is:

7b63b948004438fb6535acb00f6771dc509708d83ad43a425a18a2a5ec82852c

The companion files are gold_labels_and_rationales_v1.json and PROTOCOL_v1.md. The 15 diagnostic IDs are RF-ID01 through RF-ID15, and the 15 validation IDs are RF-IV01 through RF-IV15. The experiment never passes any original diagnostic/validation/holdout ticket to Nano, cloud generation, or Evidence Gate. Technical caveat: the reused src/core/dataset.ts module still initialises the bundled original 60-ticket dataset when imported, including its holdout records for structural checks. This is not an inference or holdout evaluation, but do not claim that the old holdout bytes are absent from browser memory.

## Preparation, on laptop, before real tests

Perform a human review of the label rubric and all 30 gold labels before the first inference. Record any ambiguity. If any example needs correction, create a new version and checksum before inference. Do not silently revise V1.

The following commands are proposed for the laptop after checking out the separate experiment branch. They have NOT yet been reported as executed:

    git diff --stat bcacbd2 HEAD -- src/data/tickets.json src/core/evidenceGate.ts src/core/baselineClassifier.ts src/main.ts
    npm ci
    npm run typecheck
    npm test
    npm run build
    npm run dev

With the development server running in another terminal:

    npm run test:browser

The protected-file diff should be empty, and all regressions must pass. These commands do not require the Nano-enabled desktop. Tests with injected fake classifiers are simulation only.

## Real-hardware procedure, not yet approved

The build approval for this runner does NOT authorise any real model invocation, desktop hardware session, deployment, Firebase billing change, original holdout run or cloud data transmission.

After separate approval, use Theo's compatible Chrome profile and existing App Check configuration, then open the development runner URL above.

1. Select benchmark_tickets_v1.json and acknowledge independent human gold-label review. Loading performs hash and 15/15 cohort checks, not inference.
2. Prepare Gemini Nano on-device through Firebase AI Logic.
3. Run the first complete diagnostic exactly once. Preserve the automatic JSON export. If zero mistakes: CEILING; stop without any cloud call.
4. Only when mistakes exist, explicitly confirm sending those synthetic diagnostic errors to cloud Firebase AI Logic. Save the candidates JSON. There is no independent regeneration.
5. Run validation 1, then validation 2, against the same candidate set. Preserve both JSON exports and the final repeatability verdict JSON.
6. Keep all failures and all exports. No selective reruns. Do not modify the original labels, baseline instruction, thresholds, candidate list, model configuration or sampling after observing results.

Every candidate must pass BOTH frozen gates with a net gain of at least two tickets in each run, no invalid outputs, no per-class F1 regression and gain exceeding observed baseline flips. A single passing run is NOT repeatable improvement.

The new benchmark is targeted synthetic evidence, not a representative sample of live support tickets. It contains no independently untouched final test set of its own. Any success is ONLY a validation-stage finding; generalisation remains unproven. The original holdout remains untouched and requires separate approval.

## Security and review

The runner has no cloud fallback, no automatic rule publication, no secret field in JSON exports, and no access to real support data. It permits cloud transfer of synthetic diagnostic mistakes only after explicit on-screen confirmation. Keep App Check debug tokens out of Git, screenshots and video. Confirm browser downloads were actually saved. No submitted demo may label simulated tests as live Nano results.
