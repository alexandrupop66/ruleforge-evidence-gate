# RuleForge — Public Release Preflight Audit

**Date:** 29 November 2026 (UK)  
**Candidate branch:** `release/public-ready-20261129-preflight` (private)  
**Base:** `release/ruleforge-ui-final-20261129`  
**Status:** **CONDITIONAL GO for preparation; NOT YET AUTHORISED FOR PUBLIC DISCLOSURE.**

This is a bounded technical audit. It is not an independent penetration test, a comprehensive secret-scanner report, a claim of legal ownership of other contributors' work, or evidence of new live AI execution.

## 1. Official submission requirements checked

Official: https://firebasehybridaihackathon.devpost.com/rules

- Web (Chrome) application must use Firebase AI Logic with on-device Gemini Nano.
- Public GitHub or GitLab repository, with necessary source, assets, setup instructions and a visible open-source licence. Organiser prefers **Apache 2.0**, but permits another open-source licence.
- Judge-accessible functioning project/test instructions. Source clone without a configured Firebase environment is **not yet sufficient to demonstrate cloud inference**.
- Public YouTube demo in English or English-subtitled, maximum 3 minutes evaluated.
- Submission before the official deadline, 30 November 2026, 14:00 PST (22:00 GMT).

## 2. Scope of repository-history examination

The review was performed through authenticated read-only GitHub repository APIs before preparing this release:

- All **8 existing branch heads** as of the start of the review (main, release, fix, feature, experiment and archive branches).
- **47 distinct commits** reachable from those branches (including commits unique to archive branches).
- Commit-by-commit changed filenames and textual patches were checked for known Google API key, GitHub token, AWS access key, private key, high-risk secret-key and Firebase App Check debug-token signatures.
- Suspicious tracked filenames and added/changed environment templates were reviewed. No tracked `.env.local`, PEM private key or service account secret file was found in the commit histories inspected.
- The two relevant historical changes to `.env.example` were checked: their Firebase/App Check variables are **empty placeholders**.
- Three historical `docs/evidence/2026-11-22-p3/*.json` records in the development branch were separately opened and checked for common secret/PII patterns; no matches were found.
- The already archived final UI ZIP was previously CRC/SHA-256 verified (176/176 manifest entries) and contained no `.env.local`.
- Repository `.gitignore` excludes `.env`, `.env.*`, local overrides, service-account files and private key formats.

**Result:** no credential signatures or sensitive tracked files were identified by these checks.

**Limits:** There has been no local `gitleaks`/`trufflehog` scan, GitHub Advanced Security alert review, authenticated verification against *all* possible credential providers, or inspection of unreachable/reflog-only Git objects. Some GitHub diff responses may omit nontext patches (three bundled WOFF2 font blobs were encountered). No guarantee is made that public history is free of every secret or personally identifying detail.

**Privacy consideration:** When made public, GitHub commit author metadata, old documents and **every existing branch and historical commit** become visible to other people. Some older project documentation contains historical local Windows paths, device descriptions and names. Review those disclosures before changing visibility. Editing only the latest snapshot does not erase history.

If a real credential is later found in a commit, **rotate/revoke it before publishing**; deleting the current file alone does not remove it from the public Git history.

## 3. Release composition

- Source: TypeScript/Vite web application with Firebase AI Logic imported and used in `src/ai/firebaseClient.ts`.
- Device inference: `InferenceMode.ONLY_ON_DEVICE`, with per-result provenance verified; unknown/cloud source fails closed.
- Cloud proposals: `InferenceMode.ONLY_IN_CLOUD` for synthetic diagnostic errors when a human initiates the stage.
- Local selection: deterministic gate and explicit accept/reject outcomes; no automatic rule promotion.
- Final Theo UI CSS, HTML, three local WOFF2 font assets and their original SIL OFL text notices preserved on the base release branch.
- Top-level `LICENSE` now contains the complete **Apache License 2.0** text. All third-party font attributions remain under `licenses/`.
- Replaced outdated Stage 1 README and setup directions with final-app documentation and explicit evidence limitations.
- Core application, tests, benchmarks, experiment protocol, Firebase config logic, and archived data were **not changed in this preparation**.

## 4. Evidence boundaries and reproducibility

**24 November, independent-v1 (archived historical run only):** Nano 14/15 ON_DEVICE, a diagnostic error sent to cloud, two Gemini candidates, baseline validation 15/15 versus 13/15 for each candidate, both REJECTED, final NO_DEMONSTRATED_IMPROVEMENT. The primary diagnostic was executed twice, the same validation set was used in repeated checks, gold-label human review was not independently documented, and the protocol was a draft. Holdout not run.

**29 November, final Theo UI:** real Nano ON_DEVICE 15/15; no diagnostic errors; cloud proposer and gate correctly not invoked.

These are **separate executions**, not one continuous real final-UI end-to-end run. The code test logs supplied with the final release report 106 unit tests, 90 browser-simulation checks, typecheck/build success, but **no fresh CI/real-hardware test was performed during this documentation-only public-release preparation**.

The separate independent-v1 synthetic benchmark JSON is not currently bundled in this public-branch snapshot. It is not necessary for the main UI's built-in synthetic dataset, but limits full independent reproduction of the frozen archived run.

## 5. Publication blockers / owner approvals

1. **Contributor licensing:** confirm that the project owner and relevant contributors (including the UI contribution) authorise distributing their contributions under Apache-2.0. A licence file alone does not prove the required rights. Do not publicise without consent.
2. **Public history and privacy:** owner to approve exposure of all branch/commit history and any old docs containing development context; ideally inspect GitHub's repository secret-scanning alerts. Optionally run a local `gitleaks detect --source . --no-git` + full-history scan or equivalent before exposure.
3. **Default branch:** current GitHub default remains `main`, which still has outdated Stage 1 source/docs. Before linking to Devpost, **set the reviewed release-preflight branch as default** (or merge after an approved, tested release process). No force-push or rewriting history is authorised.
4. **Judge access:** real model/cloud demo needs authorised Firebase/App Check configuration and a Nano-capable Chrome environment. A hosted or preconfigured judge-accessible instance has not been verified. Supply valid free testing instructions/access separately without putting project secrets in Git.
5. **Final testing:** after any further code/config change, rerun applicable tests and verify the exact submitted commit. This documentation-only branch inherits previous test results rather than producing new ones.
6. **Publishing:** repository visibility, default branch, YouTube upload and Devpost final submission require separate explicit approval. No public release or deployment was performed here.

**Current recommendation:** keep private until the owner has reviewed these conditions. Do not claim production readiness or verified full end-to-end final UI execution.
